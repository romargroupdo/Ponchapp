/**
 * Prueba de vida por reto (funciones puras, testeables).
 *
 * El kiosco pide al azar una de dos acciones y la verifica cuadro a cuadro:
 *  - "blink": parpadear (los ojos se cierran y se vuelven a abrir en menos de 1 s).
 *  - "turn":  girar la cabeza hacia cualquier lado y volver al frente.
 * Además exige que los modelos antispoof ("real") y liveness ("live") de Human den, en
 * promedio, un puntaje mínimo. Una foto o una pantalla no puede parpadear ni girar en 3D
 * cuando se le pide, y suele obtener puntajes bajos en esos modelos.
 */

export type LivenessChallenge = "blink" | "turn";

export type LivenessFrame = {
  /** milisegundos (performance.now o Date.now) */
  t: number;
  /** Apertura de los ojos (alto/ancho), null si no se pudo medir */
  eyeOpenness: number | null;
  /** Giro horizontal en radianes */
  yaw: number;
  /** Antispoof 0..1 (más alto = más real) */
  real?: number;
  /** Liveness 0..1 (más alto = más vivo) */
  live?: number;
};

export type LivenessPhase = "baseline" | "waiting" | "closed" | "turned" | "passed" | "failed";
export type LivenessFailure = "timeout" | "spoof";

export type LivenessState = {
  challenge: LivenessChallenge;
  phase: LivenessPhase;
  startedAt: number | null;
  baseline: { n: number; openness: number; yaw: number };
  closedAt: number | null;
  scores: { realSum: number; realN: number; liveSum: number; liveN: number };
  failure?: LivenessFailure;
  /** Puntaje final 0..1 cuando pasa */
  score?: number;
};

export const LIVENESS = {
  baselineFrames: 3,
  /** Ojo "cerrado" si la apertura baja de este factor respecto a la línea base */
  closedRatio: 0.6,
  /** Ojo "abierto de nuevo" al superar este factor */
  reopenRatio: 0.82,
  maxClosedMs: 1000,
  turnMinDelta: 0.25,
  turnReturnDelta: 0.12,
  timeoutMs: 7000,
  minReal: 0.4,
  minLive: 0.4,
};

export const CHALLENGE_PROMPTS: Record<LivenessChallenge, string> = {
  blink: "Parpadea una vez",
  turn: "Gira la cabeza a un lado y vuelve al frente",
};

export function pickChallenge(random: () => number = Math.random): LivenessChallenge {
  return random() < 0.5 ? "blink" : "turn";
}

export function initLiveness(challenge: LivenessChallenge): LivenessState {
  return {
    challenge,
    phase: "baseline",
    startedAt: null,
    baseline: { n: 0, openness: 0, yaw: 0 },
    closedAt: null,
    scores: { realSum: 0, realN: 0, liveSum: 0, liveN: 0 },
  };
}

function finish(s: LivenessState): LivenessState {
  const real = s.scores.realN ? s.scores.realSum / s.scores.realN : null;
  const live = s.scores.liveN ? s.scores.liveSum / s.scores.liveN : null;
  if ((real !== null && real < LIVENESS.minReal) || (live !== null && live < LIVENESS.minLive)) {
    return { ...s, phase: "failed", failure: "spoof" };
  }
  const parts = [real, live].filter((x): x is number => x !== null);
  const modelScore = parts.length ? parts.reduce((a, b) => a + b, 0) / parts.length : 0.5;
  // El reto superado vale la mitad; la otra mitad, los modelos
  const score = Math.round((0.5 + 0.5 * modelScore) * 1000) / 1000;
  return { ...s, phase: "passed", score };
}

/** Avanza el estado con un cuadro nuevo. No muta el estado recibido. */
export function stepLiveness(prev: LivenessState, f: LivenessFrame): LivenessState {
  if (prev.phase === "passed" || prev.phase === "failed") return prev;
  const s: LivenessState = {
    ...prev,
    baseline: { ...prev.baseline },
    scores: { ...prev.scores },
    startedAt: prev.startedAt ?? f.t,
  };
  if (f.real !== undefined) {
    s.scores.realSum += f.real;
    s.scores.realN += 1;
  }
  if (f.live !== undefined) {
    s.scores.liveSum += f.live;
    s.scores.liveN += 1;
  }
  if (f.t - (s.startedAt ?? f.t) > LIVENESS.timeoutMs) {
    return { ...s, phase: "failed", failure: "timeout" };
  }

  // Línea base: promedio de los primeros cuadros (ojos abiertos, mirando al frente)
  if (s.phase === "baseline") {
    if (s.challenge === "blink" && f.eyeOpenness === null) return s;
    const n = s.baseline.n + 1;
    s.baseline = {
      n,
      openness: (s.baseline.openness * (n - 1) + (f.eyeOpenness ?? 0)) / n,
      yaw: (s.baseline.yaw * (n - 1) + f.yaw) / n,
    };
    if (n >= LIVENESS.baselineFrames) s.phase = "waiting";
    return s;
  }

  if (s.challenge === "blink") {
    if (f.eyeOpenness === null || s.baseline.openness <= 0) return s;
    const ratio = f.eyeOpenness / s.baseline.openness;
    if (s.phase === "waiting" && ratio < LIVENESS.closedRatio) {
      return { ...s, phase: "closed", closedAt: f.t };
    }
    if (s.phase === "closed") {
      if (f.t - (s.closedAt ?? f.t) > LIVENESS.maxClosedMs) {
        // Ojos cerrados demasiado tiempo: no cuenta como parpadeo, se espera otro
        return { ...s, phase: "waiting", closedAt: null };
      }
      if (ratio > LIVENESS.reopenRatio) return finish(s);
    }
    return s;
  }

  // Giro de cabeza
  const delta = Math.abs(f.yaw - s.baseline.yaw);
  if (s.phase === "waiting" && delta >= LIVENESS.turnMinDelta) return { ...s, phase: "turned" };
  if (s.phase === "turned" && delta <= LIVENESS.turnReturnDelta) return finish(s);
  return s;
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
