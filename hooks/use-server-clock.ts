"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** Opciones de ponche de la empresa */
export type KioskOptions = { requireBlink: boolean; punchLunch: boolean };

export type KioskStatus = {
  status: "ok";
  serverTime: string;
  device: { name: string; companyName: string; branchName: string; timezone: string };
  options: KioskOptions;
};

/**
 * Reloj del kiosco alineado con la hora del servidor (la hora oficial del ponche) y
 * latido periódico, que también trae las opciones de ponche de la empresa. Si el servidor dice que el dispositivo ya no está vinculado, recarga.
 */
const OFFSET_KEY = "ponchapp-clock-offset";

export function useServerClock(initialOptions: KioskOptions, intervalMs = 60_000) {
  const offset = useRef(0);
  const [now, setNow] = useState<Date | null>(null);
  const [online, setOnline] = useState(true);
  const [options, setOptions] = useState(initialOptions);

  useEffect(() => {
    let alive = true;
    // Si el kiosco se recarga sin conexión, usar el último desfase medido (no el reloj crudo)
    const saved = Number(localStorage.getItem(OFFSET_KEY));
    if (Number.isFinite(saved)) offset.current = saved;
    async function beat() {
      const t0 = Date.now();
      try {
        const res = await fetch(`/api/kiosk/status?offset=${Math.round(offset.current)}`, { cache: "no-store" });
        if (res.status === 401) {
          window.location.reload();
          return;
        }
        const data = (await res.json()) as KioskStatus;
        const t1 = Date.now();
        offset.current = Date.parse(data.serverTime) - (t0 + t1) / 2;
        localStorage.setItem(OFFSET_KEY, String(Math.round(offset.current)));
        if (alive) {
          setOnline(true);
          setOptions(data.options);
        }
      } catch {
        if (alive) setOnline(false);
      }
    }
    void beat();
    const hb = setInterval(beat, intervalMs);
    const tick = setInterval(() => setNow(new Date(Date.now() + offset.current)), 1000);
    const onOnline = () => void beat();
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      alive = false;
      clearInterval(hb);
      clearInterval(tick);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [intervalMs]);

  /** Hora actual del servidor (reloj del dispositivo corregido con el último desfase medido) */
  const serverNow = useCallback(() => new Date(Date.now() + offset.current), []);
  /** Un envío falló por falta de red: mostrarlo ya, sin esperar al próximo latido */
  const markOffline = useCallback(() => setOnline(false), []);

  return { now, online, options, serverNow, markOffline };
}
