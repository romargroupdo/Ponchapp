"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, CameraOff, CheckCircle2, Clock, CloudUpload, Eye, KeyRound, Loader2, LogOut, RotateCcw, ScanFace, UserX, WifiOff } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { BadgeLabel, PillTitle } from "@/components/brand/typography";
import { Button } from "@/components/ui/button";
import { FaceFrame } from "@/components/face/face-frame";
import { CAMERA_MESSAGES, useCamera } from "@/hooks/use-camera";
import { useServerClock, type KioskOptions } from "@/hooks/use-server-clock";
import { createFaceReader, getHuman } from "@/lib/face/human";
import { combine, cosine } from "@/lib/face/embedding";
import { ISSUE_MESSAGES, evaluateSample, type QualityIssue } from "@/lib/face/quality";
import { LIVENESS, LIVENESS_HINT, LIVENESS_PROMPT, eyeOpenness, initLiveness, passesSpoofCheck, stepLiveness, type LivenessState } from "@/lib/face/liveness";
import { PUNCH_TYPE_LABEL, PUNCH_TYPE_SHORT, PUNCH_TYPE_TONE, punchTypeOptions, type PunchType } from "@/lib/kiosk/labels";
import { playError, playSuccess, playWarning, unlockAudio } from "@/lib/kiosk/feedback";
import { formatInTz, initials } from "@/lib/format";
import { bumpAttempts, countQueued, enqueuePunch, isNetworkError, listQueued, removeQueued, syncOutcome, type QueuedPunch } from "@/lib/kiosk/offline-queue";
import { cn } from "@/lib/utils";
import { ManualPunchDialog } from "./manual-punch-dialog";
import { ExitDialog } from "./exit-dialog";

export type KioskDeviceInfo = { name: string; companyName: string; branchName: string };

type Employee = { firstName: string; lastName: string; code: string; photoUrl: string | null };
type Result =
  | { kind: "ok"; employee: Employee; punch: { id: string; type: PunchType; punchedAt: string; needsReview: boolean } }
  | { kind: "duplicate"; employee: Employee; lastType: PunchType; lastAt: string }
  | { kind: "no_match" | "ambiguous" | "spoof" | "timeout" }
  | { kind: "queued"; capturedAt: string }
  | { kind: "error"; message: string };

type Mode = "loading" | "scanning" | "challenge" | "verifying" | "result" | "paused";

type ApiResponse =
  | { status: "ok"; employee: Employee; punch: { id: string; type: PunchType; punchedAt: string; needsReview: boolean } }
  | { status: "duplicate"; employee: Employee; lastType: PunchType; lastAt: string }
  | { status: "no_match" | "ambiguous" }
  | { status: "error"; error: string };

/** Cuadros seguidos con un rostro bueno antes de empezar */
const READY_FRAMES = 2;
/** Sin parpadeo: tiempo mirando de frente antes de ponchar, para no ponchar a quien solo pasa por delante */
const STEADY_MS = 700;
/** Cuadros seguidos sin un rostro usable antes de empezar de nuevo */
const LOST_FRAMES = 8;
/** Cuadros que se combinan en el vector: el primero al ver a la persona y dos después de la prueba de vida, si se pide */
const SHOTS = 3;
/** Parecido mínimo entre esos cuadros: evita mezclar a dos personas (o que alguien parpadee y luego muestre una foto de otro) */
const SAME_PERSON = 0.6;
/** Quien acaba de ponchar y sigue parado ahí no vuelve a empezar */
const JUST_PUNCHED = { ms: 20_000, similarity: 0.88 };
const RESULT_MS: Record<Result["kind"], number> = { ok: 5000, duplicate: 4500, no_match: 8000, ambiguous: 8000, spoof: 6000, timeout: 3000, queued: 4500, error: 6000 };
/** Si la persona se va, el resultado se quita después de este tiempo y pasa el siguiente */
const RESULT_MIN_MS: Record<Result["kind"], number> = { ok: 1500, duplicate: 1500, no_match: 5000, ambiguous: 5000, spoof: 4000, timeout: 1500, queued: 2000, error: 4000 };
/** Tiempo máximo de espera del servidor antes de tratar el ponche como "sin conexión" */
const PUNCH_TIMEOUT_MS = 10_000;
/** Cada cuánto se intenta vaciar la cola sin conexión */
const SYNC_EVERY_MS = 30_000;

/** Un cuadro con el vector facial y los puntajes antifraude */
type Shot = { embedding: number[]; real?: number; live?: number; quality: number; thumb: string };

/** Mientras gira la cabeza no importa la pose; el vector solo existe en los cuadros de captura */
const POSE_INSENSITIVE: QualityIssue[] = ["wrong_pose", "no_embedding"];

function newScan() {
  return { ready: 0, readyAt: 0, lost: 0, live: initLiveness() as LivenessState, shots: [] as Shot[], retried: false, gone: 0 };
}

function toResult(data: ApiResponse): Result {
  switch (data.status) {
    case "ok":
      return { kind: "ok", employee: data.employee, punch: data.punch };
    case "duplicate":
      return { kind: "duplicate", employee: data.employee, lastType: data.lastType, lastAt: data.lastAt };
    case "no_match":
    case "ambiguous":
      return { kind: data.status };
    default:
      return { kind: "error", message: data.error ?? "Error inesperado" };
  }
}

export function KioskApp({ device, initialOptions }: { device: KioskDeviceInfo; initialOptions: KioskOptions }) {
  const { videoRef, status: camStatus, retry } = useCamera({ width: 960, height: 720 });
  const { now, online, options, serverNow, markOffline } = useServerClock(initialOptions);
  const { requireBlink, punchLunch } = options;
  // El bucle de la cámara lo lee de aquí para no reiniciarse si cambia la opción
  const requireBlinkRef = useRef(requireBlink);
  useEffect(() => {
    requireBlinkRef.current = requireBlink;
  }, [requireBlink]);
  const [pending, setPending] = useState(0);
  const [lastSync, setLastSync] = useState<number | null>(null);
  const syncing = useRef(false);
  const [mode, setModeState] = useState<Mode>("loading");
  const [prompt, setPrompt] = useState<string>(LIVENESS_PROMPT);
  const [alreadyDone, setAlreadyDone] = useState(false);
  const [issue, setIssue] = useState<QualityIssue | null>("no_face");
  const [faceOk, setFaceOk] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [exitOpen, setExitOpen] = useState(false);
  const [modelError, setModelError] = useState(false);

  const modeRef = useRef<Mode>("loading");
  const loop = useRef(newScan());
  /** Último ponche en este kiosco (solo en memoria), para no repetirlo si la persona no se ha ido */
  const lastPunch = useRef<{ embedding: number[]; at: number } | null>(null);
  /** El resultado no se quita antes de esta hora aunque no haya nadie en la cámara */
  const holdUntil = useRef(0);
  const resultTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const setMode = useCallback((m: Mode) => {
    modeRef.current = m;
    setModeState(m);
  }, []);

  const resetScan = useCallback(() => {
    clearTimeout(resultTimer.current);
    loop.current = newScan();
    setPrompt(LIVENESS_PROMPT);
    setResult(null);
    setMode("scanning");
  }, [setMode]);

  const showResult = useCallback(
    (r: Result) => {
      setResult(r);
      setMode("result");
      if (r.kind === "ok" || r.kind === "queued") playSuccess();
      else if (r.kind === "duplicate") playWarning();
      else playError();
      clearTimeout(resultTimer.current);
      holdUntil.current = Date.now() + RESULT_MIN_MS[r.kind];
      resultTimer.current = setTimeout(resetScan, RESULT_MS[r.kind]);
    },
    [resetScan, setMode],
  );

  /** Reinicia la cuenta regresiva del resultado (p. ej. al tocar un botón) */
  const extendResult = useCallback(
    (ms = 5000) => {
      holdUntil.current = Date.now() + ms;
      clearTimeout(resultTimer.current);
      resultTimer.current = setTimeout(resetScan, ms);
    },
    [resetScan],
  );

  const post = useCallback(async (url: string, body: unknown): Promise<ApiResponse> => {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(PUNCH_TIMEOUT_MS),
    });
    if (res.status === 401) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      // Dispositivo revocado → volver a la pantalla de vinculación
      if (data.error?.includes("vinculado")) window.location.reload();
      return { status: "error", error: data.error ?? "No autorizado" };
    }
    return (await res.json()) as ApiResponse;
  }, []);

  const refreshPending = useCallback(async () => {
    try {
      setPending(await countQueued());
    } catch {
      // IndexedDB no disponible (modo privado): el kiosco sigue funcionando en línea
    }
  }, []);

  /** Guarda el ponche en la cola local cuando no hay conexión con el servidor */
  const queuePunch = useCallback(
    async (p: Omit<QueuedPunch, "attempts">): Promise<Result> => {
      try {
        await enqueuePunch(p);
        markOffline();
        void refreshPending();
        return { kind: "queued", capturedAt: p.capturedAt };
      } catch {
        return { kind: "error", message: "Sin conexión y no se pudo guardar el ponche en este equipo. Avisa a tu supervisor." };
      }
    },
    [markOffline, refreshPending],
  );

  /** Envía los ponches guardados sin conexión, del más viejo al más nuevo */
  const syncQueue = useCallback(async () => {
    if (syncing.current) return;
    if (!navigator.onLine) {
      void refreshPending();
      return;
    }
    syncing.current = true;
    let sent = 0;
    try {
      for (const item of await listQueued()) {
        let outcome: ReturnType<typeof syncOutcome>;
        try {
          const res = await fetch("/api/kiosk/punch", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              clientUuid: item.clientUuid,
              embedding: item.embedding,
              liveness: item.liveness,
              evidence: item.evidence,
              offline: { capturedAt: item.capturedAt },
            }),
            signal: AbortSignal.timeout(15_000),
          });
          outcome = syncOutcome(res.status, (await res.json().catch(() => null)) as { status?: string } | null);
        } catch {
          outcome = "retry";
        }
        if (outcome === "done") {
          await removeQueued(item.clientUuid);
          sent += 1;
        } else {
          // Se respeta el orden: si uno falla, los siguientes esperan al próximo intento
          if (outcome === "retry") await bumpAttempts(item);
          break;
        }
      }
    } catch {
      // IndexedDB no disponible
    } finally {
      syncing.current = false;
      void refreshPending();
      if (sent > 0) setLastSync(sent);
    }
  }, [refreshPending]);

  // Vaciar la cola al abrir, al volver la conexión y cada 30 s. La cola vive en IndexedDB
  // (un sistema externo): se lee fuera del render, en un turno aparte.
  useEffect(() => {
    const first = setTimeout(() => void syncQueue(), 0);
    const t = setInterval(() => void syncQueue(), SYNC_EVERY_MS);
    const onOnline = () => void syncQueue();
    window.addEventListener("online", onOnline);
    return () => {
      clearTimeout(first);
      clearInterval(t);
      window.removeEventListener("online", onOnline);
    };
  }, [syncQueue]);
  useEffect(() => {
    if (!online) return;
    const t = setTimeout(() => void syncQueue(), 0);
    return () => clearTimeout(t);
  }, [online, syncQueue]);
  useEffect(() => {
    if (lastSync === null) return;
    const t = setTimeout(() => setLastSync(null), 10_000);
    return () => clearTimeout(t);
  }, [lastSync]);

  // Service Worker: deja el kiosco y los modelos en caché para abrir sin conexión.
  // Solo en producción: en desarrollo serviría código viejo.
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => undefined);
  }, []);

  // Pantalla siempre encendida mientras el kiosco está abierto
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    const request = async () => {
      try {
        lock = (await navigator.wakeLock?.request("screen")) ?? null;
      } catch {
        // No soportado o denegado: no es crítico
      }
    };
    void request();
    const onVisible = () => {
      if (document.visibilityState === "visible") void request();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      void lock?.release();
    };
  }, []);

  // Bucle de detección. Corre mientras la cámara esté lista; según el modo, analiza o espera.
  useEffect(() => {
    if (camStatus !== "ready") return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const reader = createFaceReader();
    const schedule = (ms: number) => {
      if (active) timer = setTimeout(() => void tick().catch(() => schedule(500)), ms);
    };

    async function submit() {
      const L = loop.current;
      const spoof = passesSpoofCheck(L.shots, !!L.live.method);
      if (!spoof.ok) return showResult({ kind: "spoof" });
      setMode("verifying");
      const embedding = combine(L.shots.map((x) => x.embedding));
      const best = L.shots.reduce((a, b) => (b.quality > a.quality ? b : a));
      const punch = {
        clientUuid: crypto.randomUUID(),
        embedding,
        liveness: { method: L.live.method === "turn" ? ("head_turn" as const) : (L.live.method ?? ("passive" as const)), score: spoof.score },
        evidence: best.thumb,
      };
      // La hora del ponche es la del momento en que se tomó, no la del envío
      const capturedAt = serverNow().toISOString();
      let r: Result;
      if (!navigator.onLine) r = await queuePunch({ ...punch, capturedAt });
      else {
        try {
          r = toResult(await post("/api/kiosk/punch", punch));
        } catch (e) {
          if (isNetworkError(e)) r = await queuePunch({ ...punch, capturedAt });
          else r = { kind: "error", message: "El servidor no respondió bien. Intenta de nuevo o avisa a tu supervisor." };
        }
      }
      if (!active || modeRef.current !== "verifying") return;
      if ((r.kind === "no_match" || r.kind === "ambiguous") && !L.retried) {
        // Un segundo intento automático con más cuadros, sin que la persona haga nada
        L.retried = true;
        L.lost = 0;
        setPrompt("Acércate un poco y mira a la cámara");
        setMode("challenge");
        return;
      }
      if (r.kind === "ok" || r.kind === "duplicate" || r.kind === "queued") lastPunch.current = { embedding, at: Date.now() };
      showResult(r);
    }

    /** Lee un cuadro completo (vector + antifraude). null si no sirve. */
    async function takeShot(video: HTMLVideoElement): Promise<Shot | null> {
      const { snap, face } = await reader.read(video, "capture");
      // El antifraude se decide con el promedio de los cuadros, no con uno solo
      const issues = evaluateSample({ ...snap, real: undefined }, "front");
      if (issues.length > 0 || !face?.embedding) return null;
      return { embedding: Array.from(face.embedding), real: face.real, live: face.live, quality: face.score * (face.real ?? 1), thumb: reader.thumbnail(face) };
    }

    async function tick() {
      if (!active) return;
      const m = modeRef.current;
      const L = loop.current;
      const video = videoRef.current;
      if (!video || video.readyState < 2 || !video.videoWidth) return schedule(200);

      if (m === "result") {
        // Si la persona ya se fue, no hacer esperar al siguiente
        if (Date.now() < holdUntil.current) return schedule(150);
        const { snap } = await reader.read(video, "track");
        if (!active) return;
        L.gone = snap.faces === 0 ? L.gone + 1 : 0;
        if (L.gone >= 2 && modeRef.current === "result" && Date.now() >= holdUntil.current) resetScan();
        return schedule(120);
      }
      if (m !== "scanning" && m !== "challenge") return schedule(100);

      // Prueba de vida superada: tomar los cuadros que faltan y enviar
      if (m === "challenge" && L.live.phase === "passed") {
        const shot = await takeShot(video);
        if (!active || modeRef.current !== m || loop.current !== L) return schedule(50);
        if (!shot || cosine(shot.embedding, L.shots[0].embedding) < SAME_PERSON) {
          L.lost += 1;
          if (L.lost >= LOST_FRAMES) resetScan();
          return schedule(20);
        }
        L.lost = 0;
        L.shots.push(shot);
        if (L.shots.length >= (L.retried ? SHOTS * 2 : SHOTS)) await submit();
        return schedule(20);
      }

      const { snap, face } = await reader.read(video, "track");
      if (!active || modeRef.current !== m || loop.current !== L) return schedule(20);
      const issues = evaluateSample(snap, "front").filter((i) => i !== "no_embedding");
      const usable = !!face && issues.every((i) => POSE_INSENSITIVE.includes(i));

      if (usable) L.live = stepLiveness(L.live, { t: performance.now(), eyeOpenness: eyeOpenness(face.mesh as number[][]), yaw: snap.yaw });

      if (m === "scanning") {
        if (!face || L.live.phase === "failed") L.live = initLiveness();
        setIssue(issues[0] ?? null);
        setFaceOk(issues.length === 0);
        if (!face) setAlreadyDone(false);
        L.ready = issues.length === 0 ? L.ready + 1 : 0;
        if (L.ready === 1) L.readyAt = performance.now();
        if (L.ready < READY_FRAMES) return schedule(face ? 10 : 120); // sin nadie, descansar el equipo
        const needsBlink = requireBlinkRef.current;
        if (!needsBlink && performance.now() - L.readyAt < STEADY_MS) return schedule(10);
        const shot = await takeShot(video);
        if (!active || modeRef.current !== m || loop.current !== L) return schedule(20);
        if (!shot) return schedule(10);
        const last = lastPunch.current;
        if (last && Date.now() - last.at < JUST_PUNCHED.ms && cosine(last.embedding, shot.embedding) >= JUST_PUNCHED.similarity) {
          L.ready = 0;
          setAlreadyDone(true);
          return schedule(600);
        }
        setAlreadyDone(false);
        L.shots = [shot];
        L.lost = 0;
        // Sin gesto obligatorio se sigue directo. Si se pide, el reloj de la prueba empieza
        // ahora; un parpadeo ya visto cuenta
        if (!needsBlink) L.live = { ...L.live, phase: "passed" };
        else if (L.live.phase !== "passed") L.live = { ...L.live, startedAt: performance.now() };
        setPrompt(L.live.phase === "passed" ? "Quieto un segundo…" : LIVENESS_PROMPT);
        setMode("challenge");
        return schedule(0);
      }

      // Esperando el parpadeo o el giro
      if (!usable) {
        L.lost += 1;
        if (L.lost >= LOST_FRAMES) resetScan(); // la persona se fue o cambió: empezar de nuevo
        return schedule(20);
      }
      L.lost = 0;
      if (L.live.phase === "failed") {
        showResult({ kind: "timeout" });
        return schedule(100);
      }
      if (L.live.phase === "passed") setPrompt("Quieto un segundo…");
      else if (performance.now() - (L.live.startedAt ?? 0) > LIVENESS.hintMs) setPrompt(LIVENESS_HINT);
      return schedule(0);
    }

    getHuman()
      .then(() => {
        if (!active) return;
        if (modeRef.current === "loading") setMode("scanning");
        schedule(0);
      })
      .catch(() => setModelError(true));

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [camStatus, videoRef, post, resetScan, setMode, showResult, serverNow, queuePunch]);

  useEffect(() => () => clearTimeout(resultTimer.current), []);

  const openManual = () => {
    unlockAudio();
    clearTimeout(resultTimer.current);
    setResult(null);
    setMode("paused");
    setManualOpen(true);
  };

  const submitManual = async (cedula: string, pin: string): Promise<string | null> => {
    let evidence: string | undefined;
    const video = videoRef.current;
    if (video && video.readyState >= 2) {
      const c = document.createElement("canvas");
      c.width = 160;
      c.height = 160;
      const side = Math.min(video.videoWidth, video.videoHeight);
      c.getContext("2d")!.drawImage(video, (video.videoWidth - side) / 2, (video.videoHeight - side) / 2, side, side, 0, 0, 160, 160);
      const webp = c.toDataURL("image/webp", 0.72);
      evidence = webp.startsWith("data:image/webp") ? webp : c.toDataURL("image/jpeg", 0.75);
    }
    try {
      const data = await post("/api/kiosk/punch/manual", { clientUuid: crypto.randomUUID(), cedula, pin, evidence });
      if (data.status === "error") return data.error;
      setManualOpen(false);
      showResult(toResult(data));
      return null;
    } catch {
      return "Sin conexión con el servidor";
    }
  };

  const changeType = async (type: PunchType) => {
    if (result?.kind !== "ok" || result.punch.type === type) return;
    extendResult();
    const prev = result;
    setResult({ ...result, punch: { ...result.punch, type } });
    try {
      const res = await fetch("/api/kiosk/punch/type", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ punchId: result.punch.id, type }),
      });
      if (!res.ok) setResult(prev);
    } catch {
      setResult(prev);
    }
  };

  const cameraFailed = camStatus === "denied" || camStatus === "unavailable" || camStatus === "error";
  const tone = mode === "challenge" ? "warn" : mode === "scanning" && faceOk ? "ok" : "idle";

  return (
    <main className="kiosk-safe flex h-dvh flex-col gap-3 overflow-hidden overscroll-none short:gap-2 md:gap-4" onPointerDown={unlockAudio}>
      {/* Encabezado */}
      <header className="flex shrink-0 items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Logo size="md" />
          <BadgeLabel badge="KIOSCO" className="hidden sm:inline-flex">
            PONCHE
          </BadgeLabel>
        </div>
        <div className="text-right">
          <p className="text-3xl font-black tabular-nums leading-none sm:text-5xl short:text-2xl">{now ? formatInTz(now, "h:mm") : "--:--"}<span className="ml-1 text-lg text-brand-muted sm:text-xl">{now ? formatInTz(now, "a") : ""}</span></p>
          <p className="text-xs font-bold text-brand-muted first-letter:uppercase sm:text-sm short:text-xs">{now ? formatInTz(now, "EEEE d 'de' MMMM") : " "}</p>
        </div>
      </header>

      {/* Ocupa lo que queda de pantalla: la cámara se estira y el panel va al lado (horizontal) o debajo (vertical) */}
      <div className="grid min-h-0 flex-1 gap-3 md:gap-4 portrait:grid-cols-[minmax(0,1fr)] portrait:grid-rows-[minmax(0,1fr)_auto] landscape:grid-cols-[minmax(0,1fr)_clamp(15rem,30vw,25rem)]">
        {/* Cámara */}
        <FaceFrame videoRef={videoRef} tone={tone} className="aspect-auto h-full min-h-0">
          {cameraFailed ? (
            <div className="absolute inset-0 grid place-items-center bg-brand-navy/90 p-6">
              <div className="max-w-sm space-y-4 text-center">
                <CameraOff className="mx-auto size-10 text-status-absent" />
                <p className="font-bold">{CAMERA_MESSAGES[camStatus]}</p>
                <Button variant="secondary" onClick={retry}>
                  <RotateCcw /> Reintentar
                </Button>
              </div>
            </div>
          ) : modelError ? (
            <div className="absolute inset-0 grid place-items-center bg-brand-navy/90 p-6 text-center">
              <div className="space-y-4">
                <p className="font-bold">No se pudieron cargar los modelos de reconocimiento facial.</p>
                <Button variant="secondary" onClick={() => window.location.reload()}>
                  <RotateCcw /> Recargar
                </Button>
              </div>
            </div>
          ) : (
            <>
              <div className="absolute inset-x-0 top-0 flex justify-center p-4 short:p-2">
                <span className="flex items-center gap-2 rounded-full bg-brand-navy/85 px-5 py-2.5 text-center text-lg font-black shadow-lg sm:text-2xl short:py-1.5 short:text-base">
                  {camStatus === "starting" ? (
                    CAMERA_MESSAGES.starting
                  ) : mode === "loading" ? (
                    "Preparando…"
                  ) : mode === "challenge" ? (
                    <>
                      {requireBlink ? <Eye className="size-6 text-brand-yellow" /> : <ScanFace className="size-6 text-brand-yellow" />}
                      {prompt}
                    </>
                  ) : mode === "verifying" ? (
                    "Verificando…"
                  ) : alreadyDone ? (
                    "¡Ya ponchaste! Que pase el siguiente"
                  ) : (
                    "Mira a la cámara"
                  )}
                </span>
              </div>
              {mode === "scanning" && issue && issue !== "no_face" && (
                <div className="absolute inset-x-0 bottom-0 flex justify-center p-4 short:p-2">
                  <span className="rounded-full bg-brand-yellow px-4 py-2 text-sm font-black text-brand-navy sm:text-base">{issue === "wrong_pose" ? "Mira de frente a la cámara" : ISSUE_MESSAGES[issue]}</span>
                </div>
              )}
              {(mode === "loading" || mode === "verifying" || camStatus === "starting") && (
                <div className="absolute inset-0 grid place-items-center">
                  <Loader2 className="size-14 animate-spin text-brand-yellow" />
                </div>
              )}
            </>
          )}
        </FaceFrame>

        {/* Panel lateral */}
        <aside className="flex min-h-0 flex-col gap-3 md:gap-4">
          {/* En pantallas pequeñas se oculta: la cámara ya dice qué hacer */}
          <div className="rounded-3xl bg-brand-card p-4 short:hidden portrait:hidden portrait:md:block lg:p-6">
            <PillTitle size="md" pill="en un segundo.">
              Ponchar
            </PillTitle>
            <ol className="mt-4 grid gap-3 text-sm font-bold text-brand-muted lg:text-base portrait:grid-cols-3">
              <li className="flex items-center gap-3">
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-yellow text-brand-navy">1</span>
                Párate frente a la cámara
              </li>
              <li className="flex items-center gap-3">
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-yellow text-brand-navy">2</span>
                {requireBlink ? "Parpadea" : "Mírala un segundo"}
              </li>
              <li className="flex items-center gap-3">
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-yellow text-brand-navy">3</span>
                ¡Listo! Escucharás un sonido
              </li>
            </ol>
          </div>
          <Button size="xl" variant="secondary" className="w-full shrink-0 px-3 text-base lg:text-lg short:h-12 short:text-sm" onClick={openManual}>
            <KeyRound /> Ponchar con cédula + PIN
          </Button>
          <div className="mt-auto flex items-center justify-between gap-3 px-2 text-xs text-brand-muted sm:text-sm">
            <div className="min-w-0">
              <p className="truncate font-bold text-white">{device.branchName}</p>
              <p className="truncate">{device.name} · {device.companyName}</p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 landscape:max-w-[55%]">
              {pending > 0 && (
                <span className="flex items-center gap-1 rounded-full bg-brand-yellow/15 px-3 py-1 text-xs font-black text-brand-yellow" title="Se envían solos al volver la conexión">
                  <CloudUpload className="size-3.5" /> {pending} por enviar
                </span>
              )}
              {lastSync !== null && pending === 0 && (
                <span className="flex items-center gap-1 rounded-full bg-status-present/15 px-3 py-1 text-xs font-black text-status-present">
                  <CheckCircle2 className="size-3.5" /> {lastSync} enviado{lastSync === 1 ? "" : "s"}
                </span>
              )}
              {!online && (
                <span className="flex items-center gap-1 rounded-full bg-status-absent/15 px-3 py-1 text-xs font-black text-status-absent">
                  <WifiOff className="size-3.5" /> Sin conexión
                </span>
              )}
              <Button variant="ghost" size="sm" onClick={() => setExitOpen(true)} aria-label="Salir del modo kiosco">
                <LogOut />
              </Button>
            </div>
          </div>
        </aside>
      </div>

      {result && <ResultOverlay result={result} onDismiss={resetScan} onManual={openManual} onChangeType={changeType} punchLunch={punchLunch} />}

      <ManualPunchDialog
        open={manualOpen}
        onOpenChange={(v) => {
          setManualOpen(v);
          if (!v && modeRef.current === "paused") resetScan();
        }}
        onSubmit={submitManual}
      />
      <ExitDialog open={exitOpen} onOpenChange={setExitOpen} />
    </main>
  );
}

function ResultOverlay({
  result,
  onDismiss,
  onManual,
  onChangeType,
  punchLunch,
}: {
  result: Result;
  onDismiss: () => void;
  onManual: () => void;
  onChangeType: (t: PunchType) => void;
  punchLunch: boolean;
}) {
  const types = result.kind === "ok" ? punchTypeOptions(punchLunch, result.punch.type) : [];
  return (
    <div className="fixed inset-0 z-40 grid place-items-center overflow-y-auto bg-brand-navy/95 p-4 short:p-2 animate-in fade-in-0" role="status" aria-live="assertive">
      <div className="w-full max-w-2xl space-y-5 text-center short:space-y-2 md:space-y-8">
        {(result.kind === "ok" || result.kind === "duplicate") && (
          <>
            <EmployeePhoto employee={result.employee} tone={result.kind === "ok" ? PUNCH_TYPE_TONE[result.punch.type].ring : "ring-brand-yellow"} />
            <div className="space-y-2">
              <p className="text-4xl font-black sm:text-5xl short:text-2xl">
                {result.kind === "ok" ? "¡Hola, " : ""}
                {result.employee.firstName}
                {result.kind === "ok" ? "!" : ` ${result.employee.lastName}`}
              </p>
              {result.kind === "ok" ? (
                <>
                  <p className={cn("flex items-center justify-center gap-3 text-2xl font-black sm:text-3xl", PUNCH_TYPE_TONE[result.punch.type].text)}>
                    <CheckCircle2 className="size-8" /> {PUNCH_TYPE_LABEL[result.punch.type]} · {formatInTz(result.punch.punchedAt, "h:mm a")}
                  </p>
                  {result.punch.needsReview && <p className="text-sm font-bold text-brand-muted">Quedó registrado y tu supervisor lo revisará.</p>}
                </>
              ) : (
                <p className="flex items-center justify-center gap-3 text-xl font-black text-brand-yellow sm:text-2xl">
                  <Clock className="size-7" /> Ya ponchaste {PUNCH_TYPE_LABEL[result.lastType].toLowerCase()} a las {formatInTz(result.lastAt, "h:mm a")}
                </p>
              )}
            </div>
            {result.kind === "ok" && (
              <div className="space-y-3">
                <p className="label-caps text-xs">¿No es correcto? Toca el tipo de ponche</p>
                <div className={cn("grid grid-cols-2 gap-3", types.length > 2 && "sm:grid-cols-4 short:grid-cols-4")}>
                  {types.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => onChangeType(t)}
                      className={cn(
                        "h-16 short:h-12 rounded-2xl text-lg font-black transition active:scale-95",
                        t === result.punch.type ? "bg-brand-yellow text-brand-navy" : "bg-brand-card text-white hover:bg-brand-card-hover",
                      )}
                    >
                      {PUNCH_TYPE_SHORT[t]}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <Button size="lg" variant="ghost" onClick={onDismiss}>
              Listo
            </Button>
          </>
        )}

        {result.kind === "queued" && (
          <>
            <WifiOff className="mx-auto size-24 short:size-12 text-brand-yellow" />
            <div className="space-y-3">
              <p className="text-4xl font-black short:text-2xl">Ponche guardado</p>
              <p className="flex items-center justify-center gap-3 text-2xl font-black text-brand-yellow">
                <Clock className="size-7" /> {formatInTz(result.capturedAt, "h:mm a")}
              </p>
              <p className="text-lg text-brand-muted short:text-sm">Sin conexión. Se confirmará solo cuando vuelva el internet; no tienes que ponchar otra vez.</p>
            </div>
            <Button size="lg" variant="ghost" onClick={onDismiss}>
              Listo
            </Button>
          </>
        )}

        {(result.kind === "no_match" || result.kind === "ambiguous") && (
          <>
            <UserX className="mx-auto size-24 short:size-12 text-status-absent" />
            <div className="space-y-3">
              <p className="text-4xl font-black short:text-2xl">No te reconocí</p>
              <p className="text-lg text-brand-muted short:text-sm">
                {result.kind === "ambiguous"
                  ? "Tu rostro se parece a más de una persona registrada. Usa tu cédula y PIN."
                  : "Acércate, quítate gorra o lentes oscuros e intenta otra vez. Si aún no tienes el rostro registrado, usa tu cédula y PIN."}
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Button size="xl" onClick={onDismiss}>
                <RotateCcw /> Intentar de nuevo
              </Button>
              <Button size="xl" variant="secondary" onClick={onManual}>
                <KeyRound /> Cédula + PIN
              </Button>
            </div>
          </>
        )}

        {(result.kind === "spoof" || result.kind === "timeout" || result.kind === "error") && (
          <>
            <AlertTriangle className={cn("mx-auto size-24 short:size-12", result.kind === "timeout" ? "text-brand-yellow" : "text-status-absent")} />
            <div className="space-y-3">
              <p className="text-4xl font-black short:text-2xl">
                {result.kind === "timeout" ? "No vi el movimiento" : result.kind === "spoof" ? "No pudimos verificarte" : "Algo salió mal"}
              </p>
              <p className="text-lg text-brand-muted short:text-sm">
                {result.kind === "timeout"
                  ? "Hazlo con calma cuando la pantalla te lo pida."
                  : result.kind === "spoof"
                    ? "Ponte frente a la cámara en persona, con buena luz. Si el problema sigue, usa tu cédula y PIN."
                    : result.kind === "error"
                      ? result.message
                      : ""}
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Button size="xl" onClick={onDismiss}>
                <RotateCcw /> Intentar de nuevo
              </Button>
              <Button size="xl" variant="secondary" onClick={onManual}>
                <KeyRound /> Cédula + PIN
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function EmployeePhoto({ employee, tone }: { employee: Employee; tone: string }) {
  return (
    <div className={cn("mx-auto grid size-32 place-items-center overflow-hidden rounded-full bg-brand-card ring-8 md:size-48 short:size-16 short:ring-4", tone)}>
      {employee.photoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- URL firmada de Supabase de corta duración
        <img src={employee.photoUrl} alt="" className="size-full object-cover" />
      ) : (
        <span className="text-5xl font-black text-brand-label md:text-6xl short:text-2xl">{initials(employee.firstName, employee.lastName)}</span>
      )}
    </div>
  );
}
