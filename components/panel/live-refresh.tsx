"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

type Status = "connecting" | "live" | "offline";

/**
 * Escucha los cambios de ponches y asistencia de la empresa (Supabase Realtime, que
 * respeta RLS) y vuelve a pedir la página al servidor. Agrupa ráfagas de cambios
 * (un ponche cambia el ponche y la asistencia) en una sola actualización.
 */
export function LiveRefresh({ companyId, debounceMs = 1500 }: { companyId: string; debounceMs?: number }) {
  const router = useRouter();
  const [status, setStatus] = useState<Status>("connecting");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    const supabase = createClient();
    const refresh = () => {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => router.refresh(), debounceMs);
    };
    const filter = `company_id=eq.${companyId}`;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let cancelled = false;

    // Realtime evalúa RLS con el token del usuario: hay que dárselo ANTES de suscribirse,
    // o el canal queda como anónimo y no recibe ningún cambio.
    void (async () => {
      const { data } = await supabase.auth.getSession();
      if (cancelled) return;
      await supabase.realtime.setAuth(data.session?.access_token ?? null);
      channel = supabase
        .channel(`hoy:${companyId}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "punches", filter }, refresh)
        .on("postgres_changes", { event: "*", schema: "public", table: "attendance_days", filter }, refresh)
        .subscribe((s) => {
          if (s === "SUBSCRIBED") setStatus("live");
          else if (s === "CHANNEL_ERROR" || s === "TIMED_OUT" || s === "CLOSED") setStatus("offline");
        });
    })();
    // El token se renueva cada hora: mantener al canal con el vigente
    const { data: authSub } = supabase.auth.onAuthStateChange((_event, session) => {
      void supabase.realtime.setAuth(session?.access_token ?? null);
    });

    // Al volver a la pestaña, traer lo que pasó mientras estaba oculta
    const onVisible = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      clearTimeout(timer.current);
      document.removeEventListener("visibilitychange", onVisible);
      authSub.subscription.unsubscribe();
      if (channel) void supabase.removeChannel(channel);
    };
  }, [companyId, debounceMs, router]);

  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-black",
        status === "live" ? "bg-status-present/15 text-status-present" : status === "offline" ? "bg-status-absent/15 text-status-absent" : "bg-white/5 text-brand-muted",
      )}
      title={status === "live" ? "Se actualiza solo con cada ponche" : status === "offline" ? "Sin conexión en tiempo real: recarga la página" : "Conectando…"}
    >
      <span className="relative flex size-2">
        {status === "live" && <span className="absolute inline-flex size-full animate-ping rounded-full bg-status-present opacity-75" />}
        <span className={cn("relative inline-flex size-2 rounded-full", status === "live" ? "bg-status-present" : status === "offline" ? "bg-status-absent" : "bg-brand-muted")} />
      </span>
      {status === "live" ? "EN VIVO" : status === "offline" ? "SIN CONEXIÓN" : "CONECTANDO"}
    </span>
  );
}
