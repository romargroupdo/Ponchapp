import { describe, expect, it } from "vitest";
import { evaluateSample, pickMainFace, poseMatches, qualityScore, type FaceSnapshot } from "@/lib/face/quality";

const good: FaceSnapshot = {
  faces: 1,
  box: [0.35, 0.25, 0.3, 0.45],
  score: 0.95,
  yaw: 0,
  pitch: 0,
  brightness: 130,
  real: 0.9,
  hasEmbedding: true,
};

describe("evaluateSample", () => {
  it("acepta un rostro frontal centrado y bien iluminado", () => {
    expect(evaluateSample(good, "front")).toEqual([]);
  });
  it("rechaza sin rostro o con varios rostros", () => {
    expect(evaluateSample({ ...good, faces: 0 }, "front")).toEqual(["no_face"]);
    expect(evaluateSample({ ...good, faces: 2 }, "front")).toEqual(["many_faces"]);
  });
  it("detecta distancia, centrado y luz", () => {
    expect(evaluateSample({ ...good, box: [0.45, 0.4, 0.1, 0.15] }, "front")).toContain("too_far");
    expect(evaluateSample({ ...good, box: [0.0, 0.25, 0.3, 0.45] }, "front")).toContain("off_center");
    expect(evaluateSample({ ...good, brightness: 30 }, "front")).toContain("too_dark");
    expect(evaluateSample({ ...good, brightness: 240 }, "front")).toContain("too_bright");
  });
  it("detecta posible suplantación", () => {
    expect(evaluateSample({ ...good, real: 0.1 }, "front")).toContain("spoof");
  });
});

describe("poseMatches", () => {
  it("exige giro y que el segundo lado sea el contrario al primero", () => {
    expect(poseMatches({ yaw: 0.3, pitch: 0 }, "left")).toBe(true);
    expect(poseMatches({ yaw: 0.05, pitch: 0 }, "left")).toBe(false);
    expect(poseMatches({ yaw: -0.3, pitch: 0 }, "right", { leftYawSign: 1 })).toBe(true);
    expect(poseMatches({ yaw: 0.3, pitch: 0 }, "right", { leftYawSign: 1 })).toBe(false);
  });
  it("frontal no acepta cabeza girada", () => {
    expect(poseMatches({ yaw: 0.3, pitch: 0 }, "front")).toBe(false);
  });
  it("arriba y abajo en sentidos opuestos", () => {
    expect(poseMatches({ yaw: 0, pitch: 0.2 }, "up")).toBe(true);
    expect(poseMatches({ yaw: 0, pitch: -0.2 }, "down", { upPitchSign: 1 })).toBe(true);
    expect(poseMatches({ yaw: 0, pitch: 0.2 }, "down", { upPitchSign: 1 })).toBe(false);
  });
});

describe("pickMainFace", () => {
  const f = (w: number) => ({ boxRaw: [0, 0, w, w] });
  it("elige al más cercano e ignora a quien espera detrás", () => {
    expect(pickMainFace([f(0.12), f(0.35)])).toEqual({ face: f(0.35), count: 1 });
  });
  it("avisa si hay dos personas igual de cerca", () => {
    expect(pickMainFace([f(0.32), f(0.35)]).count).toBe(2);
  });
  it("sin rostros", () => {
    expect(pickMainFace([])).toEqual({ face: null, count: 0 });
  });
});

describe("qualityScore", () => {
  it("devuelve un valor entre 0 y 1", () => {
    const q = qualityScore(good);
    expect(q).toBeGreaterThan(0.8);
    expect(q).toBeLessThanOrEqual(1);
  });
});
