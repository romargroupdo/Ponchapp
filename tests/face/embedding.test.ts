import { describe, expect, it } from "vitest";
import { combine, cosine, normalize } from "@/lib/face/embedding";

describe("vectores faciales", () => {
  it("el largo del vector no cambia el parecido (rostro borroso u oscuro)", () => {
    const a = [3, 1, 2];
    expect(cosine(a, a.map((x) => x * 0.2))).toBeCloseTo(1);
    expect(Math.hypot(...normalize(a))).toBeCloseTo(1);
  });

  it("combinar cuadros compensa el ruido de cada uno", () => {
    const real = [1, 1, 1, 1];
    const frames = [[1.4, 1, 0.8, 1], [0.7, 1.3, 1, 1], [1, 0.7, 1.3, 1]];
    const best = Math.max(...frames.map((f) => cosine(f, real)));
    expect(cosine(combine(frames), real)).toBeGreaterThan(best);
  });

  it("descarta un cuadro que no concuerda con los demás", () => {
    const out = combine([[1, 0.1, 0], [1, 0, 0.1], [1, 0.05, 0.05], [-1, 1, 0]]);
    expect(cosine(out, [1, 0.05, 0.05])).toBeGreaterThan(0.999);
  });

  it("no divide entre cero", () => {
    expect(cosine([0, 0], [1, 1])).toBe(0);
    expect(normalize([0, 0])).toEqual([0, 0]);
  });
});
