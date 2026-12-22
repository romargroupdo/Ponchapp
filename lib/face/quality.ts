/**
 * Validación de calidad de una muestra facial. Funciones puras (testeables):
 * reciben los datos ya extraídos del detector y devuelven si la muestra sirve.
 */

export type Pose = "front" | "left" | "right" | "up" | "down";

export type FaceSnapshot = {
  /** Cantidad de rostros detectados en el cuadro */
  faces: number;
  /** Caja del rostro normalizada 0..1: [x, y, ancho, alto] */
  box: [number, number, number, number];
  /** Puntaje del detector 0..1 */
  score: number;
  /** Ángulos en radianes */
  yaw: number;
  pitch: number;
  /** Luminancia media del rostro 0..255 */
  brightness: number;
  /** Antispoof (0..1, más alto = más real) */
  real?: number;
  /** ¿Tiene descriptor? */
  hasEmbedding: boolean;
};

export type QualityIssue =
  | "no_face"
  | "many_faces"
  | "too_far"
  | "too_close"
  | "off_center"
  | "too_dark"
  | "too_bright"
  | "low_score"
  | "spoof"
  | "wrong_pose"
  | "no_embedding";

export const ISSUE_MESSAGES: Record<QualityIssue, string> = {
  no_face: "No veo ningún rostro",
  many_faces: "De uno en uno, por favor",
  too_far: "Acércate un poco",
  too_close: "Aléjate un poco",
  off_center: "Centra tu rostro en el óvalo",
  too_dark: "Hay poca luz: busca un lugar más iluminado",
  too_bright: "Hay demasiada luz detrás o de frente",
  low_score: "No se ve claro el rostro: quédate quieto",
  spoof: "No parece un rostro real",
  wrong_pose: "Sigue la indicación de la pantalla",
  no_embedding: "Procesando…",
};

export const POSE_PROMPTS: Record<Pose, string> = {
  front: "Mira al frente",
  left: "Gira un poco la cabeza a un lado",
  right: "Ahora al otro lado",
  up: "Levanta un poco la barbilla",
  down: "Baja un poco la barbilla",
};

export const THRESHOLDS = {
  minFaceWidth: 0.18,
  maxFaceWidth: 0.75,
  maxCenterOffset: 0.22,
  // Luz del rostro, no del cuarto: una piel oscura bien iluminada puede medir 45–60
  minBrightness: 38,
  maxBrightness: 225,
  minScore: 0.75,
  minReal: 0.4,
  frontMaxYaw: 0.25,
  // Más amplio que el giro: la tableta suele estar más baja o más alta que la cara
  frontMaxPitch: 0.35,
  turnMinYaw: 0.28,
  tiltMinPitch: 0.15,
};

/**
 * Evalúa una muestra para una pose. Para "right" se pasa el signo del yaw de la
 * muestra "left" para exigir que gire hacia el lado contrario (así no
 * dependemos de la convención de signos ni de si la vista está en espejo).
 * Igual para "down" respecto de "up".
 */
export function evaluateSample(
  s: FaceSnapshot,
  pose: Pose,
  ref?: { leftYawSign?: number; upPitchSign?: number },
): QualityIssue[] {
  if (s.faces === 0) return ["no_face"];
  if (s.faces > 1) return ["many_faces"];
  const issues: QualityIssue[] = [];
  const [x, y, w, h] = s.box;
  if (w < THRESHOLDS.minFaceWidth) issues.push("too_far");
  if (w > THRESHOLDS.maxFaceWidth) issues.push("too_close");
  const cx = x + w / 2;
  const cy = y + h / 2;
  if (Math.abs(cx - 0.5) > THRESHOLDS.maxCenterOffset || Math.abs(cy - 0.5) > THRESHOLDS.maxCenterOffset + 0.05) {
    issues.push("off_center");
  }
  if (s.brightness < THRESHOLDS.minBrightness) issues.push("too_dark");
  if (s.brightness > THRESHOLDS.maxBrightness) issues.push("too_bright");
  if (s.score < THRESHOLDS.minScore) issues.push("low_score");
  if (s.real !== undefined && s.real < THRESHOLDS.minReal) issues.push("spoof");
  if (!poseMatches(s, pose, ref)) issues.push("wrong_pose");
  if (!s.hasEmbedding) issues.push("no_embedding");
  return issues;
}

export function poseMatches(s: Pick<FaceSnapshot, "yaw" | "pitch">, pose: Pose, ref?: { leftYawSign?: number; upPitchSign?: number }): boolean {
  const { yaw, pitch } = s;
  const T = THRESHOLDS;
  switch (pose) {
    case "front":
      return Math.abs(yaw) <= T.frontMaxYaw && Math.abs(pitch) <= T.frontMaxPitch;
    case "left":
      return Math.abs(yaw) >= T.turnMinYaw && Math.abs(pitch) <= T.frontMaxPitch;
    case "right":
      return Math.abs(yaw) >= T.turnMinYaw && Math.abs(pitch) <= T.frontMaxPitch && (ref?.leftYawSign === undefined || Math.sign(yaw) === -ref.leftYawSign);
    case "up":
      return Math.abs(pitch) >= T.tiltMinPitch && Math.abs(yaw) <= 0.25;
    case "down":
      return Math.abs(pitch) >= T.tiltMinPitch && Math.abs(yaw) <= 0.25 && (ref?.upPitchSign === undefined || Math.sign(pitch) === -ref.upPitchSign);
  }
}

/**
 * El rostro principal es el más grande (el más cercano). Los demás solo cuentan si son casi
 * igual de grandes: la gente que espera detrás en la fila no debe bloquear a quien poncha.
 */
export function pickMainFace<T extends { boxRaw: ArrayLike<number> }>(faces: T[]): { face: T | null; count: number } {
  if (faces.length === 0) return { face: null, count: 0 };
  const sorted = [...faces].sort((a, b) => b.boxRaw[2] - a.boxRaw[2]);
  const main = sorted[0];
  return { face: main, count: sorted.filter((f) => f.boxRaw[2] >= main.boxRaw[2] * 0.75).length };
}

/** Calidad 0..1 combinada, para guardar junto al vector. */
export function qualityScore(s: FaceSnapshot): number {
  const sizeScore = Math.min(1, s.box[2] / 0.4);
  const lightScore = 1 - Math.min(1, Math.abs(s.brightness - 130) / 130);
  return Math.round(((s.score + sizeScore + lightScore + (s.real ?? 1)) / 4) * 1000) / 1000;
}

/** Luminancia media de una región de un canvas/imagen (muestreo cada 4 px). */
export function meanLuminance(data: Uint8ClampedArray): number {
  let sum = 0;
  let n = 0;
  for (let i = 0; i < data.length; i += 16) {
    sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    n++;
  }
  return n ? sum / n : 0;
}
