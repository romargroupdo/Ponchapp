import { describe, expect, it } from "vitest";
import { EYE_INDICES, LIVENESS, eyeOpenness, initLiveness, pickChallenge, stepLiveness, type LivenessFrame, type LivenessState } from "@/lib/face/liveness";

function run(state: LivenessState, frames: Partial<LivenessFrame>[]) {
  return frames.reduce((s, f, i) => stepLiveness(s, { t: i * 100, eyeOpenness: 0.3, yaw: 0, real: 0.9, live: 0.9, ...f }), state);
}
const open = (n: number) => Array.from({ length: n }, () => ({ eyeOpenness: 0.3 }));

describe("prueba de vida: parpadeo", () => {
  it("pasa con ojos abiertos → cerrados → abiertos", () => {
    const s = run(initLiveness("blink"), [...open(3), { eyeOpenness: 0.1 }, { eyeOpenness: 0.12 }, { eyeOpenness: 0.29 }]);
    expect(s.phase).toBe("passed");
    expect(s.score).toBeGreaterThan(0.9);
  });

  it("no pasa si los ojos nunca se cierran (foto)", () => {
    const s = run(initLiveness("blink"), open(20));
    expect(s.phase).toBe("waiting");
  });

  it("falla por tiempo si no parpadea", () => {
    const frames = Array.from({ length: LIVENESS.timeoutMs / 100 + 2 }, () => ({ eyeOpenness: 0.3 }));
    const s = run(initLiveness("blink"), frames);
    expect(s.phase).toBe("failed");
    expect(s.failure).toBe("timeout");
  });

  it("ojos cerrados demasiado tiempo no cuenta como parpadeo", () => {
    const closed = Array.from({ length: 12 }, () => ({ eyeOpenness: 0.08 }));
    const s = run(initLiveness("blink"), [...open(3), ...closed, { eyeOpenness: 0.3 }]);
    expect(s.phase).not.toBe("passed");
  });

  it("falla como suplantación si los modelos dan puntaje bajo", () => {
    const s = [...open(3), { eyeOpenness: 0.1 }, { eyeOpenness: 0.3 }].reduce(
      (st, f, i) => stepLiveness(st, { t: i * 100, yaw: 0, real: 0.2, live: 0.2, ...f }),
      initLiveness("blink"),
    );
    expect(s.phase).toBe("failed");
    expect(s.failure).toBe("spoof");
  });

  it("ignora cuadros sin medición de ojos para la línea base", () => {
    const s = run(initLiveness("blink"), [{ eyeOpenness: null }, { eyeOpenness: null }, ...open(2)]);
    expect(s.phase).toBe("baseline");
  });
});

describe("prueba de vida: giro de cabeza", () => {
  it("pasa al girar y volver al frente (cualquier lado)", () => {
    for (const side of [1, -1]) {
      const s = run(initLiveness("turn"), [{}, {}, {}, { yaw: 0.15 * side }, { yaw: 0.35 * side }, { yaw: 0.2 * side }, { yaw: 0.05 * side }]);
      expect(s.phase).toBe("passed");
    }
  });

  it("no pasa si gira pero no vuelve", () => {
    const s = run(initLiveness("turn"), [{}, {}, {}, { yaw: 0.4 }, { yaw: 0.4 }]);
    expect(s.phase).toBe("turned");
  });

  it("mide el giro respecto a la línea base, no a cero", () => {
    const s = run(initLiveness("turn"), [{ yaw: 0.2 }, { yaw: 0.2 }, { yaw: 0.2 }, { yaw: 0.4 }]);
    expect(s.phase).toBe("waiting");
  });
});

describe("pickChallenge", () => {
  it("elige según el azar", () => {
    expect(pickChallenge(() => 0.1)).toBe("blink");
    expect(pickChallenge(() => 0.9)).toBe("turn");
  });
});

describe("eyeOpenness", () => {
  function meshWithEyes(vertical: number) {
    const mesh = Array.from({ length: 468 }, () => [0, 0, 0]);
    for (const [p1, p2, p3, p4, p5, p6] of [EYE_INDICES.left, EYE_INDICES.right]) {
      mesh[p1] = [0, 0, 0];
      mesh[p4] = [10, 0, 0];
      mesh[p2] = [3, -vertical / 2, 0];
      mesh[p6] = [3, vertical / 2, 0];
      mesh[p3] = [7, -vertical / 2, 0];
      mesh[p5] = [7, vertical / 2, 0];
    }
    return mesh;
  }
  it("calcula la relación de aspecto", () => {
    expect(eyeOpenness(meshWithEyes(3))).toBeCloseTo(0.3);
    expect(eyeOpenness(meshWithEyes(1))).toBeCloseTo(0.1);
  });
  it("devuelve null sin malla completa", () => {
    expect(eyeOpenness(undefined)).toBeNull();
    expect(eyeOpenness([[0, 0]])).toBeNull();
  });
});
