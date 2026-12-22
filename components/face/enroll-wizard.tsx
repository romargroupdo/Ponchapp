"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CameraOff, CheckCircle2, Loader2, RotateCcw, ScanFace, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { BadgeLabel, PillTitle } from "@/components/brand/typography";
import { FaceFrame } from "@/components/face/face-frame";
import { CAMERA_MESSAGES, useCamera } from "@/hooks/use-camera";
import { FACE_MODEL_VERSION, getHuman } from "@/lib/face/human";
import {
  ISSUE_MESSAGES,
  POSE_PROMPTS,
  evaluateSample,
  meanLuminance,
  qualityScore,
  type FaceSnapshot,
  type Pose,
  type QualityIssue,
} from "@/lib/face/quality";
import { acceptConsent, enrollFace } from "@/app/(panel)/empleados/actions";
import { cn } from "@/lib/utils";

const POSES: Pose[] = ["front", "left", "right", "up", "down"];
const MIN_SAMPLES = 3;
const STABLE_FRAMES = 4;
const POSE_LABEL: Record<Pose, string> = { front: "Frente", left: "Lado 1", right: "Lado 2", up: "Arriba", down: "Abajo" };

type Sample = { pose: Pose; quality: number; embedding: number[] };
type Props = {
  employeeId: string;
  employeeName: string;
  hasConsent: boolean;
  consent: { id: string; body: string; version: number };
};

export function EnrollWizard(props: Props) {
  const [consented, setConsented] = useState(props.hasConsent);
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
  const [samples, setSamples] = useState<Sample[]>([]);
  const [issues, setIssues] = useState<QualityIssue[]>(["no_face"]);
  const [flash, setFlash] = useState(false);
  const [message, setMessage] = useState<string>("");

  // Estado mutable del bucle (evita re-render por frame)
  const loop = useRef({ stable: 0, poseIdx: 0, leftYawSign: undefined as number | undefined, upPitchSign: undefined as number | undefined, samples: [] as Sample[] });
  // Cambiar runId reinicia el bucle de captura (botón "Intentar de nuevo")
  const [runId, setRunId] = useState(0);
  const [finished, setFinished] = useState(false);

  const submit = useCallback(
    async (all: Sample[]) => {
      setFinished(true);
      setPhase("saving");
      const res = await enrollFace({ employeeId, modelVersion: FACE_MODEL_VERSION, samples: all });
      if (res.ok) {
        setPhase("done");
        toast.success(`Rostro enrolado con ${res.samples} muestras`);
      } else if (res.duplicate) {
        setPhase("duplicate");
        setMessage(`${res.error} Coincide con ${res.duplicate.name} (similitud ${(res.duplicate.similarity * 100).toFixed(0)} %).`);
      } else {
        setPhase("error");
        setMessage(res.error);
      }
    },
    [employeeId],
  );

  // Bucle de detección: corre mientras la cámara esté lista y no se haya terminado
  useEffect(() => {
    if (status !== "ready" || finished) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const canvas = document.createElement("canvas");
    canvas.width = 48;
    canvas.height = 48;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    const L = loop.current;
    const schedule = (ms: number) => {
      if (active) timer = setTimeout(tick, ms);
    };

    function capture(sample: Sample, snap: FaceSnapshot) {
      if (sample.pose === "left") L.leftYawSign = Math.sign(snap.yaw);
      if (sample.pose === "up") L.upPitchSign = Math.sign(snap.pitch);
      L.samples = [...L.samples, sample];
      L.stable = 0;
      setSamples(L.samples);
      setFlash(true);
      setTimeout(() => setFlash(false), 450);
      if (L.samples.length >= POSES.length) {
        active = false;
        void submit(L.samples);
        return;
      }
      L.poseIdx += 1;
      setPoseIdx(L.poseIdx);
      schedule(900); // pausa breve para leer la siguiente indicación
    }

    async function tick() {
      const video = videoRef.current;
      if (!active) return;
      if (!video || video.readyState < 2) return schedule(200);
      const human = await getHuman();
      const res = await human.detect(video);
      if (!active) return;

      const faces = res.face.filter((f) => f.score >= 0.5);
      const f = faces[0];
      let snap: FaceSnapshot = { faces: faces.length, box: [0, 0, 0, 0], score: 0, yaw: 0, pitch: 0, brightness: 0, hasEmbedding: false };
      if (f) {
        const [bx, by, bw, bh] = f.box;
        ctx.drawImage(video, bx, by, bw, bh, 0, 0, 48, 48);
        snap = {
          faces: faces.length,
          box: f.boxRaw as [number, number, number, number],
          score: f.score,
          yaw: f.rotation?.angle.yaw ?? 0,
          pitch: f.rotation?.angle.pitch ?? 0,
          brightness: meanLuminance(ctx.getImageData(0, 0, 48, 48).data),
          real: f.real,
          hasEmbedding: (f.embedding?.length ?? 0) === 1024,
        };
      }
      const pose = POSES[L.poseIdx];
      const found = evaluateSample(snap, pose, { leftYawSign: L.leftYawSign, upPitchSign: L.upPitchSign });
      setIssues(found);
      if (found.length === 0 && f?.embedding) {
        L.stable += 1;
        if (L.stable >= STABLE_FRAMES) {
          return capture({ pose, quality: qualityScore(snap), embedding: Array.from(f.embedding) }, snap);
        }
      } else {
        L.stable = 0;
      }
      schedule(90);
    }

    getHuman()
      .then(() => {
        if (!active) return;
        setPhase("capturing");
        void tick();
      })
      .catch(() => {
        setPhase("error");
        setMessage("No se pudieron cargar los modelos de reconocimiento facial. Revisa la conexión y recarga.");
      });

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [status, finished, runId, videoRef, submit]);

  const restart = () => {
    loop.current = { stable: 0, poseIdx: 0, leftYawSign: undefined, upPitchSign: undefined, samples: [] };
    setSamples([]);
    setPoseIdx(0);
    setMessage("");
    setFinished(false);
    setPhase("loading");
    setRunId((n) => n + 1);
  };

  const pose = POSES[poseIdx];
  const ok = issues.length === 0;
  const cameraFailed = status === "denied" || status === "unavailable" || status === "error";
  const tone = phase !== "capturing" ? "idle" : flash || ok ? "ok" : issues.includes("no_face") ? "idle" : "warn";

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
                  ? "Cargando modelos…"
                  : phase === "capturing"
                    ? POSE_PROMPTS[pose]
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
        {flash && <div className="absolute inset-0 animate-pulse bg-status-present/20" />}
        {!cameraFailed && (phase === "loading" || phase === "saving" || status === "starting") && (
          <div className="absolute inset-0 grid place-items-center">
            <Loader2 className="size-12 animate-spin text-brand-yellow" />
          </div>
        )}
      </FaceFrame>

      <div className="space-y-4">
        <Card className="rounded-3xl">
          <CardContent className="space-y-4 p-6">
            <BadgeLabel badge="PASO 2">MUESTRAS · {samples.length} / {POSES.length}</BadgeLabel>
            <p className="font-bold">{employeeName}</p>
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
                    {i >= MIN_SAMPLES && <span className="ml-auto text-xs font-semibold opacity-70">opcional</span>}
                  </li>
                );
              })}
            </ol>
            {phase === "capturing" && samples.length >= MIN_SAMPLES && (
              <Button size="lg" className="w-full" onClick={() => submit(samples)}>
                Terminar con {samples.length} muestras
              </Button>
            )}
          </CardContent>
        </Card>

        {phase === "done" && (
          <Card className="rounded-3xl border-status-present/50 bg-status-present/10">
            <CardContent className="space-y-4 p-6">
              <p className="flex items-center gap-2 text-lg font-black text-status-present">
                <CheckCircle2 /> Rostro enrolado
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
          Consejos: buena luz de frente, sin gorra ni lentes oscuros, una sola persona en cámara. La captura es automática cuando el óvalo se pone verde.
        </p>
      </div>
    </div>
  );
}
