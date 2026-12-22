import { formatDistanceToNow } from "date-fns";
import { es } from "date-fns/locale";
import { AlertTriangle, MonitorSmartphone } from "lucide-react";
import { requireAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent } from "@/components/ui/card";
import { Chip } from "@/components/brand/status";
import { DeviceMenu, NewDeviceDialog, PairingCode } from "./device-dialogs";

const ONLINE_MS = 3 * 60 * 1000;

export default async function DevicesPage() {
  const ctx = await requireAdmin();
  const supabase = await createClient();
  const [{ data: devices }, { data: branches }] = await Promise.all([
    supabase
      .from("devices")
      .select("id, name, pairing_code, paired_at, last_seen_at, clock_offset_ms, active, locked_until, branch:branches(name)")
      .eq("company_id", ctx.company.id)
      .order("created_at"),
    supabase.from("branches").select("id, name").eq("company_id", ctx.company.id).eq("active", true).order("name"),
  ]);
  // eslint-disable-next-line react-hooks/purity -- página dinámica: la hora de la solicitud es intencional
  const now = Date.now();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-brand-muted">
          Cada kiosco es una tablet o computadora con cámara donde los empleados ponchan. Se vincula una sola vez abriendo{" "}
          <b className="text-white">/kiosco</b> en ese equipo.
        </p>
        <NewDeviceDialog branches={branches ?? []} />
      </div>

      {(devices ?? []).length === 0 && (
        <Card className="rounded-3xl">
          <CardContent className="flex flex-col items-center gap-3 p-10 text-center">
            <MonitorSmartphone className="size-10 text-brand-label" />
            <p className="font-bold">Aún no hay kioscos</p>
            <p className="text-sm text-brand-muted">Crea uno para empezar a ponchar.</p>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {(devices ?? []).map((d) => {
          const seen = d.last_seen_at ? Date.parse(d.last_seen_at) : null;
          const isOnline = seen !== null && now - seen < ONLINE_MS;
          const locked = d.locked_until !== null && Date.parse(d.locked_until) > now;
          const drift = d.clock_offset_ms !== null && Math.abs(d.clock_offset_ms) > 60_000;
          return (
            <Card key={d.id} className="rounded-3xl">
              <CardContent className="space-y-4 p-6">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate font-heading text-lg font-black">{d.name}</h3>
                    <p className="text-sm text-brand-muted">{d.branch?.name}</p>
                  </div>
                  <DeviceMenu id={d.id} name={d.name} active={d.active} />
                </div>
                <div className="flex flex-wrap gap-2">
                  {!d.active ? (
                    <Chip tone="neutral">Inactivo</Chip>
                  ) : !d.paired_at ? (
                    <Chip tone="warn">Esperando vinculación</Chip>
                  ) : isOnline ? (
                    <Chip tone="good">En línea</Chip>
                  ) : (
                    <Chip tone="bad">Sin señal</Chip>
                  )}
                  {locked && <Chip tone="bad">Bloqueado por PIN</Chip>}
                </div>
                {!d.paired_at && d.active && <PairingCode code={d.pairing_code} />}
                {d.paired_at && (
                  <p className="text-sm text-brand-muted">
                    {seen ? `Última señal ${formatDistanceToNow(seen, { addSuffix: true, locale: es })}` : "Sin señal todavía"}
                  </p>
                )}
                {drift && (
                  <p className="flex items-center gap-2 text-xs font-bold text-status-late">
                    <AlertTriangle className="size-4" /> El reloj del equipo difiere {Math.round(Math.abs(d.clock_offset_ms!) / 60000)} min del servidor (los ponches usan la hora del servidor).
                  </p>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
