/** Operaciones con vectores faciales (funciones puras, testeables). */

export function normalize(v: ArrayLike<number>): number[] {
  let sum = 0;
  for (let i = 0; i < v.length; i++) sum += v[i] * v[i];
  const n = Math.sqrt(sum) || 1;
  return Array.from(v, (x) => x / n);
}

/** Parecido entre dos rostros por dirección: 1 = idénticos, 0 = nada que ver */
export function cosine(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

function mean(vectors: number[][]): number[] {
  const out = new Array<number>(vectors[0].length).fill(0);
  for (const v of vectors) for (let i = 0; i < v.length; i++) out[i] += v[i];
  return normalize(out);
}

/** Un cuadro que se parece menos que esto al resto salió movido o es de otra persona */
const OUTLIER = 0.6;

/**
 * Combina varios cuadros de la misma persona en un solo vector: el ruido de cada cuadro
 * (luz, movimiento, gesto) se compensa. Con 3 o más, descarta los que no concuerdan.
 */
export function combine(vectors: ArrayLike<number>[]): number[] {
  const unit = vectors.map(normalize);
  const center = mean(unit);
  if (unit.length < 3) return center;
  const good = unit.filter((v) => cosine(v, center) >= OUTLIER);
  return good.length >= 2 ? mean(good) : center;
}
