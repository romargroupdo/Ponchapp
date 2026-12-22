import { describe, expect, it } from "vitest";
import { decideMatch, isValidEmbedding, sniffImage } from "@/lib/kiosk/match";

describe("decideMatch", () => {
  const c = (similarity: number, secondSimilarity: number | null = null) => ({ employeeId: "e1", similarity, secondSimilarity });

  it("acepta por encima del umbral con margen suficiente", () => {
    expect(decideMatch(c(0.8, 0.3), 0.55, 0.04)).toEqual({ kind: "match", employeeId: "e1", similarity: 0.8 });
  });
  it("acepta sin segundo candidato", () => {
    expect(decideMatch(c(0.6), 0.55, 0.04).kind).toBe("match");
  });
  it("rechaza por debajo del umbral", () => {
    expect(decideMatch(c(0.5), 0.55, 0.04).kind).toBe("no_match");
  });
  it("rechaza sin candidatos", () => {
    expect(decideMatch(null, 0.55, 0.04)).toEqual({ kind: "no_match", similarity: null });
  });
  it("marca ambiguo si el segundo está demasiado cerca", () => {
    expect(decideMatch(c(0.7, 0.68), 0.55, 0.04).kind).toBe("ambiguous");
  });
  it("el umbral es inclusivo", () => {
    expect(decideMatch(c(0.55, 0.2), 0.55, 0.04).kind).toBe("match");
  });
});

describe("isValidEmbedding", () => {
  it("exige 1024 números finitos", () => {
    expect(isValidEmbedding(Array(1024).fill(0.1))).toBe(true);
    expect(isValidEmbedding(Array(1023).fill(0.1))).toBe(false);
    expect(isValidEmbedding([...Array(1023).fill(0.1), Number.NaN])).toBe(false);
    expect(isValidEmbedding("x")).toBe(false);
  });
});

describe("sniffImage", () => {
  it("reconoce WebP y JPEG por sus bytes", () => {
    const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0]);
    expect(sniffImage(webp)).toBe("image/webp");
    expect(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffImage(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBeNull();
  });
});
