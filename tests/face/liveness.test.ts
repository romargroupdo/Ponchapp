import { describe, expect, it } from "vitest";
import { EYE_INDICES, LIVENESS, eyeOpenness, initLiveness, passesSpoofCheck, stepLiveness, type LivenessFrame } from "@/lib/face/liveness";

function run(frames: Partial<LivenessFrame>[], stepMs = 80) {
  return frames.reduce((s, f, i) => stepLiveness(s, { t: i * stepMs, eyeOpenness: 0.3, yaw: 0, ...f }), initLiveness());
}
const open = (n: number) => Array.from({ length: n }, () => ({ eyeOpenness: 0.3 }));

describe("prueba de vida: parpadeo", () => {
  it("pasa con ojos abiertos → cerrados → abiertos", () => {
    expect(run([...open(3), { eyeOpenness: 0.1 }, { eyeOpenness: 0.29 }])).toMatchObject({ phase: "passed", method: "blink" });
  });

  it("no pasa si los ojos nunca se cierran (foto)", () => {
    expect(run(open(40)).phase).toBe("waiting");
  });

  it("no pasa con el temblor normal de la medición", () => {
    const noisy = Array.from({ length: 60 }, (_, i) => ({ eyeOpenness: 0.3 + (i % 2 ? 0.04 : -0.04), yaw: i % 3 ? 0.04 : -0.04 }));
    expect(run(noisy).phase).toBe("waiting");
  });

  it("falla por tiempo si no hace nada", () => {
    expect(run(open(Math.ceil(LIVENESS.timeoutMs / 80) + 2)).phase).toBe("failed");
  });

  it("ojos cerrados demasiado tiempo no cuenta como parpadeo", () => {
    const closed = Array.from({ length: 15 }, () => ({ eyeOpenness: 0.08 }));
    expect(run([...open(3), ...closed, { eyeOpenness: 0.3 }]).phase).toBe("waiting");
  });

  it("corrige la referencia si empezó con los ojos a medio cerrar", () => {
    const s = run([{ eyeOpenness: 0.15 }, { eyeOpenness: 0.15 }, { eyeOpenness: 0.15 }, ...open(10), { eyeOpenness: 0.12 }, { eyeOpenness: 0.3 }]);
    expect(s).toMatchObject({ phase: "passed", method: "blink" });
  });
});

describe("prueba de vida: giro de cabeza", () => {
  it("pasa al girar y volver al frente (cualquier lado)", () => {
    for (const side of [1, -1]) {
      expect(run([{}, {}, {}, { yaw: 0.15 * side }, { yaw: 0.35 * side }, { yaw: 0.2 * side }, { yaw: 0.05 * side }])).toMatchObject({ phase: "passed", method: "turn" });
    }
  });

  it("no pasa si gira pero no vuelve", () => {
    expect(run([{}, {}, {}, { yaw: 0.4 }, { yaw: 0.4 }]).phase).toBe("waiting");
  });

  it("mide el giro respecto a la referencia, no a cero", () => {
    expect(run([{ yaw: 0.2 }, { yaw: 0.2 }, { yaw: 0.2 }, { yaw: 0.4 }, { yaw: 0.2 }]).phase).toBe("waiting");
  });

  it("vale aunque no se puedan medir los ojos (lentes)", () => {
    const g = [0, 0, 0, 0.35, 0].map((yaw) => ({ yaw, eyeOpenness: null }));
    expect(run(g)).toMatchObject({ phase: "passed", method: "turn" });
  });
});

describe("passesSpoofCheck", () => {
  it("decide con el promedio de los cuadros, no con uno solo", () => {
    expect(passesSpoofCheck([{ real: 0.3, live: 0.9 }, { real: 0.8, live: 0.9 }, { real: 0.8, live: 0.9 }]).ok).toBe(true);
    expect(passesSpoofCheck([{ real: 0.2, live: 0.9 }, { real: 0.3, live: 0.9 }, { real: 0.4, live: 0.9 }]).ok).toBe(false);
    expect(passesSpoofCheck([{ real: 0.9, live: 0.1 }]).ok).toBe(false);
  });
  it("sin parpadeo exige lo mismo a los modelos y no suma puntos por el gesto", () => {
    expect(passesSpoofCheck([{ real: 0.2, live: 0.9 }], false).ok).toBe(false);
    expect(passesSpoofCheck([{ real: 0.8, live: 0.6 }], false)).toEqual({ ok: true, score: 0.7 });
    expect(passesSpoofCheck([{ real: 0.8, live: 0.6 }]).score).toBe(0.85);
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
