"use client";

import { useEffect, useRef, useState } from "react";

export type KioskStatus = {
  status: "ok";
  serverTime: string;
  device: { name: string; companyName: string; branchName: string; timezone: string };
};

/**
 * Reloj del kiosco alineado con la hora del servidor (la hora oficial del ponche) y
 * latido periódico. Si el servidor dice que el dispositivo ya no está vinculado, recarga.
 */
export function useServerClock(intervalMs = 60_000) {
  const offset = useRef(0);
  const [now, setNow] = useState<Date | null>(null);
  const [online, setOnline] = useState(true);

  useEffect(() => {
    let alive = true;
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
        if (alive) setOnline(true);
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

  return { now, online };
}
