"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, CameraOff, CheckCircle2, Clock, CloudUpload, Eye, KeyRound, Loader2, LogOut, MoveHorizontal, RotateCcw, UserX, WifiOff } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { BadgeLabel, PillTitle } from "@/components/brand/typography";
import { Button } from "@/components/ui/button";
import { FaceFrame } from "@/components/face/face-frame";
import { CAMERA_MESSAGES, useCamera } from "@/hooks/use-camera";
import { useServerClock } from "@/hooks/use-server-clock";
import { getHuman } from "@/lib/face/human";
import { ISSUE_MESSAGES, evaluateSample, meanLuminance, type FaceSnapshot, type QualityIssue } from "@/lib/face/quality";
import { CHALLENGE_PROMPTS, eyeOpenness, initLiveness, pickChallenge, stepLiveness, type LivenessChallenge, type LivenessState } from "@/lib/face/liveness";
import { PUNCH_TYPES, PUNCH_TYPE_LABEL, PUNCH_TYPE_SHORT, PUNCH_TYPE_TONE, type PunchType } from "@/lib/kiosk/labels";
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

/** Cuadros seguidos con un rostro bueno antes de lanzar el reto */
const READY_FRAMES = 3;
/** Cuadros seguidos sin rostro durante el reto antes de cancelarlo */
const LOST_FRAMES = 6;
const RESULT_MS: Record<Result["kind"], number> = { ok: 6000, duplicate: 4500, no_match: 9000, ambiguous: 9000, spoof: 7000, timeout: 4000, queued: 5000, error: 6000 };
/** Tiempo máximo de espera del servidor antes de tratar el ponche como "sin conexión" */
const PUNCH_TIMEOUT_MS = 10_000;
/** Cada cuánto se intenta vaciar la cola sin conexión */
const SYNC_EVERY_MS = 30_000;

/** Cuadros donde no importa la pose (durante el giro de cabeza): solo calidad básica */
const POSE_INSENSITIVE: QualityIssue[] = ["wrong_pose", "no_embedding"];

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

export function KioskApp({ device }: { device: KioskDeviceInfo }) {
  const { videoRef, status: camStatus, retry } = useCamera({ width: 960, height: 720 });
  const { now, online, serverNow, markOffline } = useServerClock();
  const [pending, setPending] = useState(0);
  const [lastSync, setLastSync] = useState<number | null>(null);
  const syncing = useRef(false);
  const [mode, setModeState] = useState<Mode>("loading");
  const [challenge, setChallenge] = useState<LivenessChallenge | null>(null);
  const [issue, setIssue] = useState<QualityIssue | null>("no_face");
  const [faceOk, setFaceOk] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [exitOpen, setExitOpen] = useState(false);
  const [modelError, setModelError] = useState(false);

  const modeRef = useRef<Mode>("loading");
  const loop = useRef({
    ready: 0,
    lost: 0,
    liveness: null as LivenessState | null,
    best: null as null | { embedding: number[]; quality: number; thumb: string | null },
  });
  const resultTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const setMode = useCallback((m: Mode) => {
    modeRef.current = m;
    setModeState(m);
  }, []);

  const resetScan = useCallback(() => {
    clearTimeout(resultTimer.current);
    loop.current = { ready: 0, lost: 0, liveness: null, best: null };
    setChallenge(null);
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
      resultTimer.current = setTimeout(resetScan, RESULT_MS[r.kind]);
    },
    [resetScan, setMode],
  );

  /** Reinicia la cuenta regresiva del resultado (p. ej. al tocar un botón) */
  const extendResult = useCallback(
    (ms = 5000) => {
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
    const lum = document.createElement("canvas");
    lum.width = 48;
    lum.height = 48;
    const lumCtx = lum.getContext("2d", { willReadFrequently: true })!;
    const thumb = document.createElement("canvas");
    thumb.width = 160;
    thumb.height = 160;
    const thumbCtx = thumb.getContext("2d")!;
    const L = loop.current;
    const schedule = (ms: number) => {
      if (active) timer = setTimeout(tick, ms);
    };

    function captureThumb(video: HTMLVideoElement, box: [number, number, number, number]): string | null {
      const [x, y, w, h] = box;
      const size = Math.max(w, h) * 1.35;
      const cx = x + w / 2;
      const cy = y + h / 2;
      thumbCtx.drawImage(video, cx - size / 2, cy - size / 2, size, size, 0, 0, 160, 160);
      const webp = thumb.toDataURL("image/webp", 0.72);
      return webp.startsWith("data:image/webp") ? webp : thumb.toDataURL("image/jpeg", 0.75);
    }

    async function submit() {
      const best = L.best;
      const lv = L.liveness;
      if (!best || !lv || lv.phase !== "passed") return;
      setMode("verifying");
      const punch = {
        clientUuid: crypto.randomUUID(),
        embedding: best.embedding,
        liveness: { method: lv.challenge === "blink" ? ("blink" as const) : ("head_turn" as const), score: lv.score ?? 0.5 },
        evidence: best.thumb ?? undefined,
      };
      // La hora del ponche es la del momento en que se tomó, no la del envío
      const capturedAt = serverNow().toISOString();
      if (!navigator.onLine) {
        showResult(await queuePunch({ ...punch, capturedAt }));
        return;
      }
      try {
        showResult(toResult(await post("/api/kiosk/punch", punch)));
      } catch (e) {
        if (isNetworkError(e)) showResult(await queuePunch({ ...punch, capturedAt }));
        else showResult({ kind: "error", message: "El servidor no respondió bien. Intenta de nuevo o avisa a tu supervisor." });
      }
    }

    async function tick() {
      if (!active) return;
      const m = modeRef.current;
      if (m !== "scanning" && m !== "challenge") return schedule(250);
      const video = videoRef.current;
      if (!video || video.readyState < 2) return schedule(200);
      const human = await getHuman();
      const res = await human.detect(video);
      if (!active || modeRef.current !== m) return schedule(50);

      const faces = res.face.filter((f) => f.score >= 0.5);
      const f = faces[0];
      let snap: FaceSnapshot = { faces: faces.length, box: [0, 0, 0, 0], score: 0, yaw: 0, pitch: 0, brightness: 0, hasEmbedding: false };
      if (f) {
        const [bx, by, bw, bh] = f.box;
        lumCtx.drawImage(video, bx, by, bw, bh, 0, 0, 48, 48);
        snap = {
          faces: faces.length,
          box: f.boxRaw as [number, number, number, number],
          score: f.score,
          yaw: f.rotation?.angle.yaw ?? 0,
          pitch: f.rotation?.angle.pitch ?? 0,
          brightness: meanLuminance(lumCtx.getImageData(0, 0, 48, 48).data),
          real: f.real,
          hasEmbedding: (f.embedding?.length ?? 0) === 1024,
        };
      }
      const issues = evaluateSample(snap, "front");
      const frontalOk = issues.length === 0 && !!f?.embedding;
      const basicOk = issues.every((i) => POSE_INSENSITIVE.includes(i));

      if (m === "scanning") {
        setIssue(issues[0] ?? null);
        setFaceOk(frontalOk);
        L.ready = frontalOk ? L.ready + 1 : 0;
        if (L.ready >= READY_FRAMES) {
          const c = pickChallenge();
          L.liveness = initLiveness(c);
          L.best = null;
          L.lost = 0;
          setChallenge(c);
          setMode("challenge");
        }
        return schedule(80);
      }

      // Reto de vida en curso
      if (!f || faces.length !== 1 || !basicOk) {
        L.lost += 1;
        if (L.lost >= LOST_FRAMES) resetScan(); // la persona se fue o cambió: empezar de nuevo
        return schedule(60);
      }
      L.lost = 0;
      const lv = stepLiveness(L.liveness ?? initLiveness("blink"), {
        t: performance.now(),
        eyeOpenness: eyeOpenness(f.mesh as number[][]),
        yaw: snap.yaw,
        real: f.real,
        live: f.live,
      });
      L.liveness = lv;
      // Guardar el mejor cuadro frontal (para el vector y la evidencia)
      if (frontalOk && f.embedding) {
        const quality = f.score * (f.real ?? 1);
        if (!L.best || quality > L.best.quality) {
          L.best = { embedding: Array.from(f.embedding), quality, thumb: captureThumb(video, f.box as [number, number, number, number]) };
        }
      }
      if (lv.phase === "failed") {
        showResult({ kind: lv.failure === "spoof" ? "spoof" : "timeout" });
        return schedule(250);
      }
      if (lv.phase === "passed") {
        if (L.best) {
          void submit();
          return schedule(250);
        }
        // Pasó el reto pero aún no hay un cuadro frontal: seguir hasta tenerlo
      }
      return schedule(50);
    }

    getHuman()
      .then(() => {
        if (!active) return;
        if (modeRef.current === "loading") setMode("scanning");
        void tick();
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
    <main className="flex min-h-dvh flex-col gap-4 p-4 sm:p-6" onPointerDown={unlockAudio}>
      {/* Encabezado */}
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Logo size="md" />
          <BadgeLabel badge="KIOSCO" className="hidden sm:inline-flex">
            PONCHE
          </BadgeLabel>
        </div>
        <div className="text-right">
          <p className="text-4xl font-black tabular-nums leading-none sm:text-5xl">{now ? formatInTz(now, "h:mm") : "--:--"}<span className="ml-1 text-lg text-brand-muted sm:text-xl">{now ? formatInTz(now, "a") : ""}</span></p>
          <p className="text-sm font-bold text-brand-muted first-letter:uppercase">{now ? formatInTz(now, "EEEE d 'de' MMMM") : " "}</p>
        </div>
      </header>

      <div className="grid flex-1 gap-4 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-6">
        {/* Cámara */}
        <FaceFrame videoRef={videoRef} tone={tone} className="self-start lg:max-h-[calc(100dvh-9rem)]">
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
              <div className="absolute inset-x-0 top-0 flex justify-center p-4">
                <span className="flex items-center gap-2 rounded-full bg-brand-navy/85 px-5 py-2.5 text-center text-lg font-black shadow-lg sm:text-2xl">
                  {camStatus === "starting" ? (
                    CAMERA_MESSAGES.starting
                  ) : mode === "loading" ? (
                    "Preparando…"
                  ) : mode === "challenge" && challenge ? (
                    <>
                      {challenge === "blink" ? <Eye className="size-6 text-brand-yellow" /> : <MoveHorizontal className="size-6 text-brand-yellow" />}
                      {CHALLENGE_PROMPTS[challenge]}
                    </>
                  ) : mode === "verifying" ? (
                    "Verificando…"
                  ) : (
                    "Mira a la cámara"
                  )}
                </span>
              </div>
              {mode === "scanning" && issue && issue !== "no_face" && issue !== "no_embedding" && (
                <div className="absolute inset-x-0 bottom-0 flex justify-center p-4">
                  <span className="rounded-full bg-brand-yellow px-4 py-2 text-sm font-black text-brand-navy sm:text-base">{ISSUE_MESSAGES[issue]}</span>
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
        <aside className="flex flex-col gap-4">
          <div className="rounded-3xl bg-brand-card p-6">
            <PillTitle size="lg" pill="en un segundo.">
              Ponchar
            </PillTitle>
            <ol className="mt-5 space-y-3 text-base font-bold text-brand-muted">
              <li className="flex items-center gap-3">
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-yellow text-brand-navy">1</span>
                Párate frente a la cámara
              </li>
              <li className="flex items-center gap-3">
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-yellow text-brand-navy">2</span>
                Haz lo que te pida la pantalla
              </li>
              <li className="flex items-center gap-3">
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-yellow text-brand-navy">3</span>
                ¡Listo! Escucharás un sonido
              </li>
            </ol>
          </div>
          <Button size="xl" variant="secondary" className="w-full" onClick={openManual}>
            <KeyRound /> Ponchar con cédula + PIN
          </Button>
          <div className="mt-auto flex items-center justify-between gap-3 px-2 text-sm text-brand-muted">
            <div className="min-w-0">
              <p className="truncate font-bold text-white">{device.branchName}</p>
              <p className="truncate">{device.name} · {device.companyName}</p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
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

      {result && <ResultOverlay result={result} onDismiss={resetScan} onManual={openManual} onChangeType={changeType} />}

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
}: {
  result: Result;
  onDismiss: () => void;
  onManual: () => void;
  onChangeType: (t: PunchType) => void;
}) {
  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-brand-navy/95 p-6 animate-in fade-in-0" role="status" aria-live="assertive">
      <div className="w-full max-w-2xl space-y-8 text-center">
        {(result.kind === "ok" || result.kind === "duplicate") && (
          <>
            <EmployeePhoto employee={result.employee} tone={result.kind === "ok" ? PUNCH_TYPE_TONE[result.punch.type].ring : "ring-brand-yellow"} />
            <div className="space-y-2">
              <p className="text-4xl font-black sm:text-5xl">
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
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {PUNCH_TYPES.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => onChangeType(t)}
                      className={cn(
                        "h-16 rounded-2xl text-lg font-black transition active:scale-95",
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
            <WifiOff className="mx-auto size-24 text-brand-yellow" />
            <div className="space-y-3">
              <p className="text-4xl font-black">Ponche guardado</p>
              <p className="flex items-center justify-center gap-3 text-2xl font-black text-brand-yellow">
                <Clock className="size-7" /> {formatInTz(result.capturedAt, "h:mm a")}
              </p>
              <p className="text-lg text-brand-muted">Sin conexión. Se confirmará solo cuando vuelva el internet; no tienes que ponchar otra vez.</p>
            </div>
            <Button size="lg" variant="ghost" onClick={onDismiss}>
              Listo
            </Button>
          </>
        )}

        {(result.kind === "no_match" || result.kind === "ambiguous") && (
          <>
            <UserX className="mx-auto size-24 text-status-absent" />
            <div className="space-y-3">
              <p className="text-4xl font-black">No te reconocí</p>
              <p className="text-lg text-brand-muted">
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
            <AlertTriangle className={cn("mx-auto size-24", result.kind === "timeout" ? "text-brand-yellow" : "text-status-absent")} />
            <div className="space-y-3">
              <p className="text-4xl font-black">
                {result.kind === "timeout" ? "No vi el movimiento" : result.kind === "spoof" ? "No pudimos verificarte" : "Algo salió mal"}
              </p>
              <p className="text-lg text-brand-muted">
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
    <div className={cn("mx-auto grid size-40 place-items-center overflow-hidden rounded-full bg-brand-card ring-8 sm:size-48", tone)}>
      {employee.photoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- URL firmada de Supabase de corta duración
        <img src={employee.photoUrl} alt="" className="size-full object-cover" />
      ) : (
        <span className="text-6xl font-black text-brand-label">{initials(employee.firstName, employee.lastName)}</span>
      )}
    </div>
  );
}
