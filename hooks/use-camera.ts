"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type CameraStatus = "idle" | "starting" | "ready" | "denied" | "unavailable" | "error";

/** Abre la cámara frontal y la conecta a un <video>. Libera la cámara al desmontar. */
export function useCamera({ autoStart = true, width = 1280, height = 720 } = {}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [status, setStatus] = useState<CameraStatus>(autoStart ? "starting" : "idle");

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  const start = useCallback(async () => {
    try {
      // Si el navegador no soporta cámara, getUserMedia lanza TypeError → "unavailable"
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: "user", width: { ideal: width }, height: { ideal: height } },
      });
      streamRef.current = stream;
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play().catch(() => undefined);
      }
      setStatus("ready");
    } catch (err) {
      const name = err instanceof DOMException ? err.name : "TypeError";
      setStatus(
        name === "NotAllowedError" ? "denied" : name === "NotFoundError" || name === "TypeError" ? "unavailable" : "error",
      );
    }
  }, [width, height]);

  /** Reintentar manualmente (p. ej. tras conceder el permiso). */
  const retry = useCallback(() => {
    setStatus("starting");
    void start();
  }, [start]);

  useEffect(() => {
    if (!autoStart) return;
    // Diferido a una microtarea: el estado solo cambia tras la respuesta de la cámara
    queueMicrotask(() => void start());
    return stop;
  }, [autoStart, start, stop]);

  return { videoRef, status, retry, stop };
}

export const CAMERA_MESSAGES: Record<CameraStatus, string> = {
  idle: "",
  starting: "Encendiendo la cámara…",
  ready: "",
  denied: "Permiso de cámara denegado. Habilítalo en el navegador (ícono del candado en la barra de direcciones) y recarga.",
  unavailable: "No se encontró una cámara en este dispositivo.",
  error: "No se pudo abrir la cámara. ¿La está usando otra aplicación?",
};
