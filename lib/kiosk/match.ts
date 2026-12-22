/**
 * Decisión de identificación facial (función pura, se prueba en tests/kiosk).
 *  - match:     el mejor candidato supera el umbral y le saca suficiente ventaja al segundo.
 *  - ambiguous: supera el umbral pero el segundo candidato está demasiado cerca (posible gemelo
 *               o enrolamiento de baja calidad). Se rechaza y se ofrece el PIN.
 *  - no_match:  nadie supera el umbral.
 */
export type MatchCandidate = { employeeId: string; similarity: number; secondSimilarity: number | null };
export type MatchDecision =
  | { kind: "match"; employeeId: string; similarity: number }
  | { kind: "ambiguous"; similarity: number }
  | { kind: "no_match"; similarity: number | null };

export function decideMatch(c: MatchCandidate | null, threshold: number, minMargin: number): MatchDecision {
  if (!c || !Number.isFinite(c.similarity) || c.similarity < threshold) {
    return { kind: "no_match", similarity: c?.similarity ?? null };
  }
  if (c.secondSimilarity !== null && c.similarity - c.secondSimilarity < minMargin) {
    return { kind: "ambiguous", similarity: c.similarity };
  }
  return { kind: "match", employeeId: c.employeeId, similarity: c.similarity };
}

/** Valida que el descriptor tenga el largo esperado y solo números finitos. */
export function isValidEmbedding(v: unknown, length = 1024): v is number[] {
  return Array.isArray(v) && v.length === length && v.every((x) => typeof x === "number" && Number.isFinite(x));
}

/** Detecta WebP o JPEG por sus bytes mágicos (no confiamos en el tipo declarado). */
export function sniffImage(buf: Uint8Array): "image/webp" | "image/jpeg" | null {
  if (buf.length > 12 && buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 &&
      buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50) return "image/webp";
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  return null;
}
