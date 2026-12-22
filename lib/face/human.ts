"use client";

import type { Config, Human as HumanType } from "@vladmandic/human";

/** Versión del modelo de descriptores: se guarda con cada vector para poder migrar en el futuro. */
export const FACE_MODEL_VERSION = "human-3.3-faceres-1024";

const config: Partial<Config> = {
  backend: "webgl",
  modelBasePath: "/models/",
  cacheSensitivity: 0, // siempre procesar el frame (necesario para detectar parpadeo)
  filter: { enabled: true, equalization: true, flip: false },
  face: {
    enabled: true,
    detector: { enabled: true, rotation: true, maxDetected: 3, minConfidence: 0.5, return: false },
    mesh: { enabled: true },
    iris: { enabled: true },
    attention: { enabled: false },
    description: { enabled: true, minConfidence: 0.5 },
    emotion: { enabled: false },
    antispoof: { enabled: true },
    liveness: { enabled: true },
    gear: { enabled: false },
  },
  body: { enabled: false },
  hand: { enabled: false },
  object: { enabled: false },
  segmentation: { enabled: false },
  gesture: { enabled: true },
};

let instance: Promise<HumanType> | null = null;

/** Carga Human una sola vez (modelos + calentamiento). Solo en el navegador. */
export function getHuman(): Promise<HumanType> {
  if (!instance) {
    instance = (async () => {
      const { Human } = await import("@vladmandic/human");
      const human = new Human(config) as HumanType;
      await human.load();
      await human.warmup();
      return human;
    })().catch((err) => {
      instance = null;
      throw err;
    });
  }
  return instance;
}
