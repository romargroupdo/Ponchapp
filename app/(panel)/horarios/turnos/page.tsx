import { Clock, Moon } from "lucide-react";
import { requireStaff } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { todayInTz } from "@/lib/format";
import { formatDays, formatMinutes, formatTime, SHIFT_COLOR_CLASS, shiftMinutes } from "@/lib/schedules";
import { Card, CardContent } from "@/components/ui/card";
import { Chip } from "@/components/brand/status";
import { ShiftDialog, ShiftMenu } from "./shift-dialogs";
import { AssignmentTable } from "./assignment-table";

export default async function ShiftsPage() {
  const ctx = await requireStaff();
  const isAdmin = ctx.role === "admin";
  const supabase = await createClient();
  const today = todayInTz();

  const [{ data: shifts }, { data: employees }, { data: assignments }] = await Promise.all([
    supabase.from("shifts").select("*").eq("company_id", ctx.company.id).order("active", { ascending: false }).order("start_time"),
    supabase
      .from("employees")
      .select("id, code, first_name, last_name, branch:branches(name)")
      .eq("company_id", ctx.company.id)
      .eq("status", "active")
      .order("first_name"),
    supabase
      .from("employee_shifts")
      .select("employee_id, shift_id, valid_from, valid_to")
      .eq("company_id", ctx.company.id)
      .or(`valid_to.is.null,valid_to.gte.${today}`)
      .order("valid_from"),
  ]);

  const shiftList = shifts ?? [];
  const counts = new Map<string, number>();
  const rows = (employees ?? []).map((e) => {
    const mine = (assignments ?? []).filter((a) => a.employee_id === e.id);
    const current = mine.find((a) => a.valid_from <= today) ?? null;
    const next = mine.find((a) => a.valid_from > today) ?? null;
    if (current) counts.set(current.shift_id, (counts.get(current.shift_id) ?? 0) + 1);
    return {
      id: e.id,
      name: `${e.first_name} ${e.last_name}`,
      code: e.code,
      branch: e.branch?.name ?? "",
      currentShiftId: current?.shift_id ?? null,
      nextShiftId: next?.shift_id ?? null,
      nextFrom: next?.valid_from ?? null,
    };
  });

  return (
    <div className="space-y-8">
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="max-w-2xl text-sm text-brand-muted">
            Un turno define la hora de entrada y salida, los días que se trabaja, las tolerancias y el almuerzo. Si la salida es antes que la entrada, el turno cruza la medianoche.
          </p>
          {isAdmin && <ShiftDialog />}
        </div>
        {shiftList.length === 0 ? (
          <Card className="rounded-3xl">
            <CardContent className="flex flex-col items-center gap-3 p-10 text-center">
              <Clock className="size-10 text-brand-label" />
              <p className="font-bold">Aún no hay turnos</p>
              <p className="text-sm text-brand-muted">{isAdmin ? "Crea el primero para calcular tardanzas y ausencias." : "Pide a un administrador que cree los turnos."}</p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {shiftList.map((s) => {
              const color = SHIFT_COLOR_CLASS[s.color] ?? SHIFT_COLOR_CLASS.yellow;
              const overnight = s.end_time < s.start_time;
              return (
                <Card key={s.id} className={`rounded-3xl ${s.active ? "" : "opacity-60"}`}>
                  <CardContent className="space-y-3 p-6">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className={`size-3 shrink-0 rounded-full ${color.dot}`} />
                        <h3 className="truncate font-heading text-lg font-black">{s.name}</h3>
                      </div>
                      {isAdmin && <ShiftMenu shift={s} />}
                    </div>
                    <p className="font-heading text-2xl font-black">
                      {formatTime(s.start_time)} <span className="text-brand-muted">–</span> {formatTime(s.end_time)}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Chip>{formatDays(s.days_of_week)}</Chip>
                      <Chip tone="info">{formatMinutes(shiftMinutes(s))} por día</Chip>
                      {overnight && (
                        <Chip tone="info">
                          <Moon className="size-3" /> Nocturno
                        </Chip>
                      )}
                      {!s.active && <Chip>Inactivo</Chip>}
                    </div>
                    <p className="text-sm text-brand-muted">
                      Tolerancia {s.late_tolerance_min} min · Almuerzo {s.lunch_minutes ? `${s.lunch_minutes} min${s.lunch_paid ? " pagado" : ""}` : "no aplica"}
                    </p>
                    <p className="text-sm font-bold text-brand-label">
                      {counts.get(s.id) ?? 0} empleado{counts.get(s.id) === 1 ? "" : "s"} hoy
                    </p>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      <section className="space-y-4">
        <div>
          <h2 className="font-heading text-xl font-black">Turno de cada empleado</h2>
          <p className="text-sm text-brand-muted">
            Marca uno o varios empleados y asígnales un turno desde una fecha. El turno anterior termina el día antes; las fechas pasadas se recalculan.
          </p>
        </div>
        <AssignmentTable
          rows={rows}
          shifts={shiftList.filter((s) => s.active).map((s) => ({ id: s.id, name: s.name, color: s.color, start: s.start_time, end: s.end_time }))}
          allShifts={Object.fromEntries(shiftList.map((s) => [s.id, { name: s.name, color: s.color }]))}
          today={today}
        />
      </section>
    </div>
  );
}
