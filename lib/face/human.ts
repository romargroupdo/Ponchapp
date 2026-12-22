"use client";

import type { Config, FaceResult, Human as HumanType } from "@vladmandic/human";
import { meanLuminance, pickMainFace, type FaceSnapshot } from "./quality";

/** Versión del modelo de descriptores: se guarda con cada vector para poder migrar en el futuro. */
export const FACE_MODEL_VERSION = "human-3.3-faceres-1024";

/**
 * Tamaño al que se analiza la cámara. Los modelos recortan el rostro a 256 px o menos:
 * analizar más grande solo gasta tiempo.
 */
const FRAME_HEIGHT = 480;

/** Ancho mínimo del rostro en píxeles: quien espera detrás en la fila no se analiza */
const MIN_FACE_PX = 60;

/**
 * Los modelos se usan en dos modos porque correrlos todos en cada cuadro tarda ~300 ms en
 * un equipo modesto: a esa velocidad un parpadeo (100–300 ms) pasa sin verse.
 *  - track:   seguir el rostro (posición, giro, ojos). ~4 veces más rápido.
 *  - capture: sacar el vector facial y los puntajes antifraude. Solo unos pocos cuadros.
 * human.detect() recuerda la última configuración, así que cada modo define TODO lo que cambia.
 */
function modeConfig(mode: "track" | "capture"): Partial<Config> {
  const capture = mode === "capture";
  return {
    // track: reutiliza la posición del rostro entre cuadros (el detector corre cada skipFrames
    // o skipTime). capture: 0 = todo se calcula de nuevo, sin resultados de un cuadro anterior.
    cacheSensitivity: capture ? 0 : 1e9,
    // La ecualización forma parte de cómo se calcularon los vectores guardados: no quitarla
    filter: { enabled: true, equalization: capture, autoBrightness: false, flip: false },
    face: {
      enabled: true,
      // minConfidence baja: ve antes los rostros con poca luz; evaluateSample exige después la calidad
      detector: { enabled: true, rotation: true, maxDetected: 3, minConfidence: 0.35, minSize: MIN_FACE_PX, skipFrames: 8, skipTime: 800, return: false },
      mesh: { enabled: true },
      iris: { enabled: !capture },
      attention: { enabled: false },
      description: { enabled: capture, minConfidence: 0.5, skipFrames: 0, skipTime: 0 },
      emotion: { enabled: false },
      antispoof: { enabled: capture, skipFrames: 0, skipTime: 0 },
      liveness: { enabled: capture, skipFrames: 0, skipTime: 0 },
      gear: { enabled: false },
    },
  } as Partial<Config>;
}

const TRACK = modeConfig("track");
const CAPTURE = modeConfig("capture");

let instance: Promise<HumanType> | null = null;

/** Carga Human una sola vez (modelos + calentamiento). Solo en el navegador. */
export function getHuman(): Promise<HumanType> {
  if (!instance) {
    instance = (async () => {
      const { Human } = await import("@vladmandic/human");
      const face = { ...CAPTURE.face, iris: { enabled: true } } as Config["face"];
      const human = new Human({
        ...CAPTURE,
        face,
        backend: "webgl",
        modelBasePath: "/models/",
        warmup: "face", // la imagen pequeña: prepara los mismos modelos en un tercio del tiempo
        body: { enabled: false },
        hand: { enabled: false },
        object: { enabled: false },
        segmentation: { enabled: false },
        gesture: { enabled: false },
      } as Partial<Config>) as HumanType;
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

export type FaceReading = {
  snap: FaceSnapshot;
  /** Rostro principal (el más cercano a la cámara) */
  face: FaceResult | null;
};

export type FaceReader = {
  read(video: HTMLVideoElement, mode: "track" | "capture"): Promise<FaceReading>;
  /** Miniatura 160×160 del último cuadro leído */
  thumbnail(face: FaceResult): string;
};

/** Lector de rostros sobre un <video>. Cada pantalla crea el suyo. */
export function createFaceReader(): FaceReader {
  // Se analiza una copia fija del cuadro: la luz y la miniatura salen de la misma imagen
  const frame = document.createElement("canvas");
  const frameCtx = frame.getContext("2d")!;
  const small = document.createElement("canvas");
  small.width = small.height = 48;
  const smallCtx = small.getContext("2d", { willReadFrequently: true })!;

  return {
    async read(video, mode) {
      const human = await getHuman();
      const width = Math.round((FRAME_HEIGHT * video.videoWidth) / video.videoHeight);
      if (frame.width !== width || frame.height !== FRAME_HEIGHT) {
        frame.width = width;
        frame.height = FRAME_HEIGHT;
      }
      frameCtx.drawImage(video, 0, 0, width, FRAME_HEIGHT);
      const res = await human.detect(frame, mode === "capture" ? CAPTURE : TRACK);
      const all = res.face.filter((f) => f.score >= 0.5);
      const { face, count } = pickMainFace(all);
      if (!face) {
        return { face: null, snap: { faces: 0, box: [0, 0, 0, 0], score: 0, yaw: 0, pitch: 0, brightness: 0, hasEmbedding: false } };
      }
      const [x, y, w, h] = face.box;
      smallCtx.drawImage(frame, x, y, w, h, 0, 0, 48, 48);
      return {
        face,
        snap: {
          faces: count,
          box: face.boxRaw as [number, number, number, number],
          score: face.score,
          yaw: face.rotation?.angle.yaw ?? 0,
          pitch: face.rotation?.angle.pitch ?? 0,
          brightness: meanLuminance(smallCtx.getImageData(0, 0, 48, 48).data),
          real: mode === "capture" ? face.real : undefined,
          hasEmbedding: mode === "capture" && face.embedding?.length === 1024,
        },
      };
    },
    thumbnail(face) {
      const c = document.createElement("canvas");
      c.width = c.height = 160;
      const [x, y, w, h] = face.box;
      const size = Math.max(w, h) * 1.35;
      c.getContext("2d")!.drawImage(frame, x + w / 2 - size / 2, y + h / 2 - size / 2, size, size, 0, 0, 160, 160);
      const webp = c.toDataURL("image/webp", 0.72);
      return webp.startsWith("data:image/webp") ? webp : c.toDataURL("image/jpeg", 0.75);
    },
  };
}
