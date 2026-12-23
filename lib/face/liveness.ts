/**
 * Prueba de vida (funciones puras, testeables).
 *
 * El gesto es OPCIONAL (companies.require_blink, apagado por defecto): normalmente basta con
 * mirar a la cámara y solo deciden los modelos antifraude. Si la empresa lo pide:
 *
 * La persona demuestra que está ahí parpadeando O girando un poco la cabeza: vale lo primero
 * que haga. Se mide desde que aparece el rostro, así que un parpadeo natural basta y casi
 * nadie tiene que hacer nada a propósito. Una foto no puede hacer ninguna de las dos cosas.
 * Aparte, los modelos antispoof ("real") y liveness ("live") revisan los cuadros del vector
 * (ver passesSpoofCheck).
 */

export type LivenessMethod = "blink" | "turn";

export type LivenessFrame = {
  /** milisegundos (performance.now o Date.now) */
  t: number;
  /** Apertura de los ojos (alto/ancho), null si no se pudo medir */
  eyeOpenness: number | null;
  /** Giro horizontal en radianes */
  yaw: number;
};

export type LivenessState = {
  phase: "baseline" | "waiting" | "passed" | "failed";
  startedAt: number | null;
  /** Referencia de la persona: ojos abiertos y cabeza al frente */
  eyes: { n: number; openness: number };
  head: { n: number; yaw: number };
  closedAt: number | null;
  turned: boolean;
  /** Con qué pasó la prueba */
  method?: LivenessMethod;
};

export const LIVENESS = {
  baselineFrames: 3,
  /** Ojo "cerrado" si la apertura baja de este factor respecto a la referencia */
  closedRatio: 0.6,
  /** Ojo "abierto de nuevo" al superar este factor */
  reopenRatio: 0.82,
  maxClosedMs: 1000,
  turnMinDelta: 0.25,
  turnReturnDelta: 0.12,
  /** Si no ha parpadeado en este tiempo, la pantalla sugiere también girar la cabeza */
  hintMs: 3000,
  timeoutMs: 12_000,
  minReal: 0.4,
  minLive: 0.4,
};

export const LIVENESS_PROMPT = "Parpadea";
export const LIVENESS_HINT = "Parpadea o gira un poco la cabeza";

export function initLiveness(): LivenessState {
  return { phase: "baseline", startedAt: null, eyes: { n: 0, openness: 0 }, head: { n: 0, yaw: 0 }, closedAt: null, turned: false };
}

/** Avanza el estado con un cuadro nuevo. No muta el estado recibido. */
export function stepLiveness(prev: LivenessState, f: LivenessFrame): LivenessState {
  if (prev.phase === "passed" || prev.phase === "failed") return prev;
  const s: LivenessState = { ...prev, eyes: { ...prev.eyes }, head: { ...prev.head }, startedAt: prev.startedAt ?? f.t };
  if (f.t - (s.startedAt ?? f.t) > LIVENESS.timeoutMs) return { ...s, phase: "failed" };

  // Giro de cabeza: alejarse de la referencia y volver
  if (s.head.n < LIVENESS.baselineFrames) {
    s.head.n += 1;
    s.head.yaw += (f.yaw - s.head.yaw) / s.head.n;
  } else {
    const delta = Math.abs(f.yaw - s.head.yaw);
    if (delta >= LIVENESS.turnMinDelta) s.turned = true;
    else if (s.turned && delta <= LIVENESS.turnReturnDelta) return { ...s, phase: "passed", method: "turn" };
  }

  // Parpadeo: cerrar y abrir los ojos en menos de un segundo
  if (f.eyeOpenness !== null) {
    if (s.eyes.n < LIVENESS.baselineFrames) {
      s.eyes.n += 1;
      s.eyes.openness += (f.eyeOpenness - s.eyes.openness) / s.eyes.n;
    } else if (s.eyes.openness > 0) {
      const ratio = f.eyeOpenness / s.eyes.openness;
      if (s.closedAt === null) {
        if (ratio < LIVENESS.closedRatio) s.closedAt = f.t;
        // La referencia sube si los primeros cuadros agarraron los ojos a medio cerrar
        else if (ratio > 1) s.eyes.openness += (f.eyeOpenness - s.eyes.openness) * 0.3;
      } else if (ratio > LIVENESS.reopenRatio) {
        if (f.t - s.closedAt <= LIVENESS.maxClosedMs) return { ...s, phase: "passed", method: "blink" };
        s.closedAt = null; // estuvieron cerrados demasiado tiempo: no es un parpadeo
      }
    }
  }

  s.phase = s.head.n >= LIVENESS.baselineFrames ? "waiting" : "baseline";
  return s;
}

export type SpoofScores = { real?: number; live?: number };

/** Revisa los puntajes antifraude (promedio de los cuadros del vector) y da un puntaje final 0..1. */
export function passesSpoofCheck(frames: SpoofScores[], gesture = true): { ok: boolean; score: number } {
  const avg = (xs: (number | undefined)[]) => {
    const v = xs.filter((x): x is number => x !== undefined);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };
  const real = avg(frames.map((f) => f.real));
  const live = avg(frames.map((f) => f.live));
  const ok = (real === null || real >= LIVENESS.minReal) && (live === null || live >= LIVENESS.minLive);
  const parts = [real, live].filter((x): x is number => x !== null);
  const model = parts.length ? parts.reduce((a, b) => a + b, 0) / parts.length : 0.5;
  // Haber parpadeado o girado vale la mitad; la otra mitad, los modelos. Sin gesto, solo los modelos
  return { ok, score: Math.round((gesture ? 0.5 + 0.5 * model : model) * 1000) / 1000 };
}

type Point = number[];

function dist(a: Point | undefined, b: Point | undefined): number | null {
  if (!a || !b) return null;
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

/** Índices de la malla de 468 puntos (MediaPipe FaceMesh) para la relación de aspecto del ojo */
export const EYE_INDICES = {
  right: [33, 160, 158, 133, 153, 144],
  left: [362, 385, 387, 263, 373, 380],
} as const;

function ear(mesh: Point[], [p1, p2, p3, p4, p5, p6]: readonly number[]): number | null {
  const v1 = dist(mesh[p2], mesh[p6]);
  const v2 = dist(mesh[p3], mesh[p5]);
  const h = dist(mesh[p1], mesh[p4]);
  if (v1 === null || v2 === null || !h) return null;
  return (v1 + v2) / (2 * h);
}

/**
 * Apertura promedio de ambos ojos (Eye Aspect Ratio) a partir de la malla facial de Human.
 * ~0.25–0.35 con los ojos abiertos; baja a ~0.1 al cerrarlos.
 */
export function eyeOpenness(mesh: Point[] | undefined): number | null {
  if (!mesh || mesh.length < 468) return null;
  const r = ear(mesh, EYE_INDICES.right);
  const l = ear(mesh, EYE_INDICES.left);
  if (l === null && r === null) return null;
  if (l === null) return r;
  if (r === null) return l;
  return (l + r) / 2;
}
