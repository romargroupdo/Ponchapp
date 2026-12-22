"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CameraOff, CheckCircle2, Loader2, RotateCcw, ScanFace, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { BadgeLabel, PillTitle } from "@/components/brand/typography";
import { FaceFrame } from "@/components/face/face-frame";
import { CAMERA_MESSAGES, useCamera } from "@/hooks/use-camera";
import { combine, cosine } from "@/lib/face/embedding";
import { FACE_MODEL_VERSION, createFaceReader, getHuman } from "@/lib/face/human";
import {
  ISSUE_MESSAGES,
  POSE_PROMPTS,
  evaluateSample,
  qualityScore,
  type Pose,
  type QualityIssue,
} from "@/lib/face/quality";
import { acceptConsent, enrollFace } from "@/app/(panel)/empleados/actions";
import { cn } from "@/lib/utils";

/** Tres muestras bastan: el kiosco siempre compara de frente y los lados cubren a quien llega un poco girado */
const POSES: Pose[] = ["front", "left", "right"];
/** Cuadros que se combinan en cada muestra: más de frente, que es como se poncha */
const SHOTS: Partial<Record<Pose, number>> = { front: 5 };
const DEFAULT_SHOTS = 3;
/** Cuadros seguidos en la pose correcta antes de capturar */
const STABLE_FRAMES = 2;
/** Parecido mínimo con los cuadros anteriores: de frente y al girar */
const SAME_FRONT = 0.7;
const SAME_SIDE = 0.6;
const POSE_LABEL: Partial<Record<Pose, string>> = { front: "De frente", left: "Un lado", right: "El otro lado" };

type Sample = { pose: Pose; quality: number; embedding: number[] };
type Props = {
  employeeId: string;
  employeeName: string;
  hasConsent: boolean;
  consent: { id: string; body: string; version: number };
};

export function EnrollWizard(props: Props) {
  const [consented, setConsented] = useState(props.hasConsent);
  // Los modelos se preparan mientras se lee el consentimiento: al aceptar, ya están listos
  useEffect(() => void getHuman().catch(() => undefined), []);
  return consented ? <Capture {...props} /> : <ConsentStep {...props} onAccepted={() => setConsented(true)} />;
}

function ConsentStep({ employeeId, employeeName, consent, onAccepted }: Props & { onAccepted: () => void }) {
  const [checked, setChecked] = useState(false);
  const [pending, setPending] = useState(false);
  return (
    <Card className="max-w-3xl rounded-3xl">
      <CardContent className="space-y-6 p-6 sm:p-8">
        <BadgeLabel badge="PASO 1">CONSENTIMIENTO · VERSIÓN {consent.version}</BadgeLabel>
        <PillTitle as="h2" size="md" pill="biométricos.">
          Uso de datos
        </PillTitle>
        <div className="max-h-72 overflow-y-auto whitespace-pre-line rounded-2xl bg-brand-navy/60 p-5 text-[0.95rem] leading-relaxed text-brand-muted">
          {consent.body}
        </div>
        <label className="flex cursor-pointer items-start gap-3 rounded-2xl bg-brand-card-hover p-4">
          <Checkbox checked={checked} onCheckedChange={(v) => setChecked(v === true)} className="mt-0.5 size-5" />
          <span className="font-bold">
            {employeeName} leyó (o se le leyó) este texto y acepta el uso de sus datos biométricos.
          </span>
        </label>
        <Button
          size="xl"
          disabled={!checked || pending}
          onClick={async () => {
            setPending(true);
            const res = await acceptConsent(employeeId, consent.id);
            setPending(false);
            if (res && !res.ok) toast.error(res.error);
            else onAccepted();
          }}
        >
          {pending ? <Loader2 className="animate-spin" /> : <ShieldCheck />} Aceptar y continuar
        </Button>
      </CardContent>
    </Card>
  );
}

type Phase = "loading" | "capturing" | "saving" | "done" | "duplicate" | "error";

function Capture({ employeeId, employeeName }: Props) {
  const { videoRef, status, retry } = useCamera();
  const [phase, setPhase] = useState<Phase>("loading");
  const [poseIdx, setPoseIdx] = useState(0);
  /** Avance 0..1 de la muestra actual */
  const [progress, setProgress] = useState(0);
  const [samples, setSamples] = useState<Sample[]>([]);
  const [issues, setIssues] = useState<QualityIssue[]>(["no_face"]);
  const [message, setMessage] = useState<string>("");
  // Cambiar runId reinicia el bucle de captura (botón "Intentar de nuevo")
  const [runId, setRunId] = useState(0);
  const [finished, setFinished] = useState(false);

  // Bucle de detección: corre mientras la cámara esté lista y no se haya terminado
  useEffect(() => {
    if (status !== "ready" || finished) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const reader = createFaceReader();
    const L = {
      stable: 0,
      poseIdx: 0,
      leftYawSign: undefined as number | undefined,
      shots: [] as { embedding: number[]; quality: number }[],
      misses: 0,
      samples: [] as Sample[],
    };
    const schedule = (ms: number) => {
      if (active) timer = setTimeout(() => void tick().catch(() => schedule(500)), ms);
    };

    async function save(all: Sample[]) {
      active = false;
      setPhase("saving");
      setFinished(true);
      const res = await enrollFace({ employeeId, modelVersion: FACE_MODEL_VERSION, samples: all }).catch(() => ({ ok: false as const, error: "Sin conexión. Intenta de nuevo.", duplicate: undefined }));
      if (res.ok) {
        setPhase("done");
        toast.success("Rostro registrado");
      } else if (res.duplicate) {
        setPhase("duplicate");
        setMessage(`${res.error} Coincide con ${res.duplicate.name} (similitud ${(res.duplicate.similarity * 100).toFixed(0)} %).`);
      } else {
        setPhase("error");
        setMessage(res.error);
      }
    }

    async function tick() {
      const video = videoRef.current;
      if (!active) return;
      if (!video || video.readyState < 2 || !video.videoWidth) return schedule(200);
      const pose = POSES[L.poseIdx];
      // Seguir el rostro (rápido) hasta que esté bien colocado; entonces, cuadros completos
      const capturing = L.stable >= STABLE_FRAMES;
      const { snap, face } = await reader.read(video, capturing ? "capture" : "track");
      if (!active) return;
      const found = evaluateSample(snap, pose, { leftYawSign: L.leftYawSign }).filter((i) => capturing || i !== "no_embedding");
      setIssues(found);
      if (found.length > 0) {
        L.stable = 0;
        return schedule(10);
      }
      if (!capturing || !face?.embedding) {
        L.stable += 1;
        return schedule(10);
      }

      // Que todos los cuadros sean de la misma persona y ninguno salga movido
      const embedding = Array.from(face.embedding);
      const front = L.samples[0]?.embedding;
      const same = L.shots.every((x) => cosine(x.embedding, embedding) >= SAME_FRONT) && (!front || cosine(front, embedding) >= SAME_SIDE);
      if (!same) {
        L.misses += 1;
        if (L.misses >= 3) {
          L.shots = [];
          L.misses = 0;
          setProgress(0);
          if (front && cosine(front, embedding) < SAME_SIDE) {
            // No coincide con la muestra de frente: empezar de nuevo, no mezclar dos personas
            toast.warning("No parece la misma persona. Empezamos de nuevo: mira al frente.");
            L.stable = 0;
            L.poseIdx = 0;
            L.samples = [];
            L.leftYawSign = undefined;
            setSamples([]);
            setPoseIdx(0);
          }
          // Si no, el primer cuadro pudo ser el malo: repetir solo esta muestra
        }
        return schedule(10);
      }
      L.shots.push({ embedding, quality: qualityScore(snap) });
      const wanted = SHOTS[pose] ?? DEFAULT_SHOTS;
      setProgress(L.shots.length / wanted);
      if (L.shots.length < wanted) return schedule(10);

      if (pose === "left") L.leftYawSign = Math.sign(snap.yaw);
      const quality = L.shots.reduce((a, x) => a + x.quality, 0) / L.shots.length;
      L.samples = [...L.samples, { pose, quality, embedding: combine(L.shots.map((x) => x.embedding)) }];
      setSamples(L.samples);
      if (L.samples.length >= POSES.length) return void save(L.samples);
      L.poseIdx += 1;
      L.stable = 0;
      L.shots = [];
      L.misses = 0;
      setPoseIdx(L.poseIdx);
      setProgress(0);
      schedule(250);
    }

    getHuman()
      .then(() => {
        if (!active) return;
        setPhase("capturing");
        schedule(0);
      })
      .catch(() => {
        setPhase("error");
        setMessage("No se pudieron cargar los modelos de reconocimiento facial. Revisa la conexión y recarga.");
      });

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [status, finished, runId, videoRef, employeeId]);

  const restart = () => {
    setSamples([]);
    setPoseIdx(0);
    setProgress(0);
    setMessage("");
    setFinished(false);
    setPhase("loading");
    setRunId((n) => n + 1);
  };

  const pose = POSES[poseIdx];
  const percent = Math.round((Math.min(POSES.length, samples.length + (samples.length < POSES.length ? progress : 0)) / POSES.length) * 100);
  const ok = issues.length === 0;
  const cameraFailed = status === "denied" || status === "unavailable" || status === "error";
  const tone = phase !== "capturing" ? "idle" : ok ? "ok" : issues.includes("no_face") ? "idle" : "warn";

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <FaceFrame videoRef={videoRef} tone={tone}>
        {cameraFailed ? (
          <div className="absolute inset-0 grid place-items-center bg-brand-navy/90 p-6">
            <div className="max-w-sm space-y-4 text-center">
              <CameraOff className="mx-auto size-10 text-status-absent" />
              <p className="font-bold">{CAMERA_MESSAGES[status]}</p>
              <Button variant="secondary" onClick={retry}>
                <RotateCcw /> Reintentar
              </Button>
            </div>
          </div>
        ) : (
          <div className="absolute inset-x-0 top-0 flex justify-center p-4">
            <span className="rounded-full bg-brand-navy/85 px-5 py-2.5 text-center text-lg font-black shadow-lg sm:text-2xl">
              {status === "starting"
                ? CAMERA_MESSAGES.starting
                : phase === "loading"
                  ? "Preparando…"
                  : phase === "capturing"
                    ? progress > 0
                      ? "Quédate así…"
                      : POSE_PROMPTS[pose]
                    : phase === "saving"
                      ? "Guardando…"
                      : phase === "done"
                        ? "¡Listo!"
                        : ""}
            </span>
          </div>
        )}
        {phase === "capturing" && !ok && issues[0] !== "wrong_pose" && (
          <div className="absolute inset-x-0 bottom-0 flex justify-center p-4">
            <span className="rounded-full bg-brand-yellow px-4 py-2 text-sm font-black text-brand-navy">{ISSUE_MESSAGES[issues[0]]}</span>
          </div>
        )}
        {!cameraFailed && (phase === "loading" || phase === "saving" || status === "starting") && (
          <div className="absolute inset-0 grid place-items-center">
            <Loader2 className="size-12 animate-spin text-brand-yellow" />
          </div>
        )}
      </FaceFrame>

      <div className="space-y-4">
        <Card className="rounded-3xl">
          <CardContent className="space-y-4 p-6">
            <BadgeLabel badge="PASO 2">REGISTRO DEL ROSTRO</BadgeLabel>
            <p className="font-bold">{employeeName}</p>
            <div className="h-3 overflow-hidden rounded-full bg-brand-navy/60" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
              <div className="h-full rounded-full bg-status-present transition-[width] duration-200" style={{ width: `${percent}%` }} />
            </div>
            <ol className="space-y-2">
              {POSES.map((p, i) => {
                const done = samples.some((s) => s.pose === p);
                const current = phase === "capturing" && i === poseIdx;
                return (
                  <li
                    key={p}
                    className={cn(
                      "flex items-center gap-3 rounded-2xl px-3 py-2 text-sm font-bold",
                      current ? "bg-brand-yellow text-brand-navy" : done ? "text-status-present" : "text-brand-muted",
                    )}
                  >
                    {done ? <CheckCircle2 className="size-5" /> : <ScanFace className="size-5" />}
                    {POSE_LABEL[p]}
                  </li>
                );
              })}
            </ol>
          </CardContent>
        </Card>

        {phase === "done" && (
          <Card className="rounded-3xl border-status-present/50 bg-status-present/10">
            <CardContent className="space-y-4 p-6">
              <p className="flex items-center gap-2 text-lg font-black text-status-present">
                <CheckCircle2 /> Rostro registrado
              </p>
              <p className="text-sm text-brand-muted">Solo se guardaron los vectores numéricos; las imágenes se descartaron.</p>
              <Button asChild size="lg" className="w-full">
                <Link href={`/empleados/${employeeId}`}>Volver al empleado</Link>
              </Button>
            </CardContent>
          </Card>
        )}

        {(phase === "error" || phase === "duplicate") && (
          <Card className="rounded-3xl border-status-absent/50 bg-status-absent/10">
            <CardContent className="space-y-4 p-6">
              <p className="font-bold text-status-absent">{message}</p>
              <Button size="lg" variant="secondary" className="w-full" onClick={restart}>
                <RotateCcw /> Intentar de nuevo
              </Button>
            </CardContent>
          </Card>
        )}

        <p className="px-2 text-xs text-brand-muted">
          Toma unos segundos y es automático: solo sigue la indicación. Busca buena luz de frente y quítate la gorra y los lentes oscuros.
        </p>
      </div>
    </div>
  );
}
