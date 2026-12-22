import Link from "next/link";
import { AlertTriangle, ChevronLeft, ChevronRight, Fingerprint } from "lucide-react";
import { requireStaff } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { ensureAttendance } from "@/lib/attendance/fresh";
import { signPhotos } from "@/lib/data/employees";
import { addDays } from "@/lib/engine/time";
import { formatInTz, todayInTz } from "@/lib/format";
import { formatHours, formatMinutes, formatTime, SHIFT_COLOR_CLASS } from "@/lib/schedules";
import { StatusBadge, STATUS_LABEL, type AttendanceStatus } from "@/components/brand/status";
import { EmployeeAvatar } from "@/components/employees/employee-avatar";
import { NativeSelect } from "@/components/forms";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { RecomputeButton } from "./recompute-button";

const SUMMARY: { status: AttendanceStatus; tone: string }[] = [
  { status: "present", tone: "text-status-present" },
  { status: "late", tone: "text-status-late" },
  { status: "absent", tone: "text-status-absent" },
  { status: "excused", tone: "text-status-excused" },
  { status: "incomplete", tone: "text-status-late" },
];
const ORDER: Record<AttendanceStatus, number> = { incomplete: 0, absent: 1, late: 2, present: 3, excused: 4, holiday: 5, rest: 6 };

export default async function AttendancePage({ searchParams }: PageProps<"/horarios">) {
  const ctx = await requireStaff();
  const sp = await searchParams;
  const str = (v: string | string[] | undefined) => (typeof v === "string" && v ? v : undefined);
  const today = todayInTz();
  const raw = str(sp.fecha);
  const day = raw && /^\d{4}-\d{2}-\d{2}$/.test(raw) && raw <= today ? raw : today;
  const branch = str(sp.sucursal);
  const status = str(sp.estado) as AttendanceStatus | undefined;
  const q = str(sp.q)?.toLowerCase();

  await ensureAttendance(ctx, day, day);

  const supabase = await createClient();
  let query = supabase
    .from("attendance_days")
    .select(
      "id, status, first_in, last_out, worked_min, regular_min, ot_tier1_min, ot_tier2_min, night_min, holiday_min, rest_day_min, late_min, early_leave_min, scheduled_min, issues, locked, shift:shifts(name, color, start_time, end_time), employee:employees!inner(id, first_name, last_name, code, photo_path), branch:branches(name)",
    )
    .eq("company_id", ctx.company.id)
    .eq("work_date", day);
  if (branch) query = query.eq("branch_id", branch);
  let branchesQuery = supabase.from("branches").select("id, name").eq("company_id", ctx.company.id).order("name");
  if (ctx.branchIds) branchesQuery = branchesQuery.in("id", ctx.branchIds);
  const [{ data: rows }, { data: branches }] = await Promise.all([query, branchesQuery]);

  const all = (rows ?? []).filter((r) => !q || `${r.employee.first_name} ${r.employee.last_name} ${r.employee.code}`.toLowerCase().includes(q));
  const counts = all.reduce<Record<string, number>>((acc, r) => ((acc[r.status] = (acc[r.status] ?? 0) + 1), acc), {});
  const list = all
    .filter((r) => !status || r.status === status)
    .sort((a, b) => ORDER[a.status] - ORDER[b.status] || a.employee.first_name.localeCompare(b.employee.first_name));
  const photos = await signPhotos(list.map((r) => r.employee.photo_path));

  const linkFor = (params: Record<string, string | undefined>) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries({ fecha: day === today ? undefined : day, sucursal: branch, q: str(sp.q), estado: status, ...params })) if (v) u.set(k, v);
    const s = u.toString();
    return s ? `/horarios?${s}` : "/horarios";
  };
  const time = (iso: string | null) => (iso ? formatInTz(iso, "h:mm a") : "—");
  const dayLabel = formatInTz(`${day}T12:00:00-04:00`, "EEEE d 'de' MMMM yyyy");

  return (
    <div className="space-y-4">
      <form className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Button asChild variant="ghost" size="icon" aria-label="Día anterior">
            <Link href={linkFor({ fecha: addDays(day, -1) })}>
              <ChevronLeft />
            </Link>
          </Button>
          <Input type="date" name="fecha" defaultValue={day} max={today} className="h-10 w-40" />
          <Button asChild variant="ghost" size="icon" aria-label="Día siguiente" disabled={day >= today}>
            <Link href={linkFor({ fecha: day >= today ? undefined : addDays(day, 1) })}>
              <ChevronRight />
            </Link>
          </Button>
        </div>
        <Input name="q" placeholder="Buscar empleado o código" defaultValue={str(sp.q)} className="h-10 min-w-48 flex-1" />
        <NativeSelect name="sucursal" defaultValue={branch ?? ""} className="w-full sm:w-56">
          <option value="">Todas las sucursales</option>
          {(branches ?? []).map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </NativeSelect>
        {status && <input type="hidden" name="estado" value={status} />}
        <Button type="submit" variant="secondary" className="h-10">
          Filtrar
        </Button>
        <RecomputeButton from={day} to={day} />
      </form>

      <p className="font-heading text-xl font-black first-letter:uppercase">{day === today ? `Hoy, ${dayLabel}` : dayLabel}</p>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {SUMMARY.map((s) => {
          const active = status === s.status;
          return (
            <Link
              key={s.status}
              href={linkFor({ estado: active ? undefined : s.status })}
              className={cn(
                "rounded-2xl border bg-brand-card p-4 transition hover:bg-brand-card-hover",
                active ? "border-brand-yellow" : "border-transparent",
              )}
            >
              <p className="label-caps !text-[0.65rem]">{STATUS_LABEL[s.status]}</p>
              <p className={cn("font-heading text-3xl font-black", s.tone)}>{counts[s.status] ?? 0}</p>
            </Link>
          );
        })}
      </div>

      <Card className="rounded-3xl">
        <CardContent className="p-2 sm:p-4">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Empleado</TableHead>
                <TableHead className="hidden xl:table-cell">Turno</TableHead>
                <TableHead>Entrada / salida</TableHead>
                <TableHead className="text-right">Trabajado</TableHead>
                <TableHead className="hidden text-right lg:table-cell">Extra</TableHead>
                <TableHead className="hidden text-right 2xl:table-cell">Nocturno</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.map((r) => {
                const e = r.employee;
                const color = r.shift ? (SHIFT_COLOR_CLASS[r.shift.color] ?? SHIFT_COLOR_CLASS.yellow) : null;
                const extra = r.ot_tier1_min + r.ot_tier2_min;
                const notes = r.issues.filter((i) => i !== "Jornada en curso");
                const running = r.issues.includes("Jornada en curso");
                return (
                  <TableRow key={r.id}>
                    <TableCell>
                      <Link href={`/empleados/${e.id}`} className="flex items-center gap-3">
                        <EmployeeAvatar url={e.photo_path ? (photos.get(e.photo_path) ?? null) : null} firstName={e.first_name} lastName={e.last_name} size="sm" />
                        <span className="min-w-0">
                          <span className="block truncate font-bold">
                            {e.first_name} {e.last_name}
                          </span>
                          <span className="text-xs text-brand-muted">{e.code}</span>
                        </span>
                      </Link>
                    </TableCell>
                    <TableCell className="hidden xl:table-cell">
                      {r.shift && color ? (
                        <span className="flex flex-col">
                          <span className="flex items-center gap-1.5 text-sm font-bold">
                            <span className={`size-2 rounded-full ${color.dot}`} />
                            {r.shift.name}
                          </span>
                          {r.scheduled_min > 0 && (
                            <span className="text-xs text-brand-muted">
                              {formatTime(r.shift.start_time)} – {formatTime(r.shift.end_time)}
                            </span>
                          )}
                        </span>
                      ) : (
                        <span className="text-sm text-brand-muted">Sin turno</span>
                      )}
                    </TableCell>
                    <TableCell className="tabular-nums">
                      <span className="font-semibold">{time(r.first_in)}</span>
                      <span className="text-brand-muted"> → </span>
                      <span className="font-semibold">{running ? "en curso" : time(r.last_out)}</span>
                      {(r.late_min > 0 || r.early_leave_min > 0) && (
                        <span className="block text-xs text-status-late">
                          {r.late_min > 0 && `Tarde ${formatMinutes(r.late_min)}`}
                          {r.late_min > 0 && r.early_leave_min > 0 && " · "}
                          {r.early_leave_min > 0 && `Salió ${formatMinutes(r.early_leave_min)} antes`}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-right font-bold tabular-nums">
                      {formatHours(r.worked_min)}
                      {(r.holiday_min > 0 || r.rest_day_min > 0) && (
                        <span className="block text-xs font-normal text-status-excused">
                          {r.holiday_min > 0 ? `${formatHours(r.holiday_min)} feriado` : `${formatHours(r.rest_day_min)} descanso`}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className={cn("hidden text-right tabular-nums lg:table-cell", extra > 0 && "font-bold text-brand-yellow")}>{formatHours(extra)}</TableCell>
                    <TableCell className="hidden text-right tabular-nums 2xl:table-cell">{formatHours(r.night_min)}</TableCell>
                    <TableCell className="whitespace-normal">
                      <StatusBadge status={r.status} />
                      {notes.length > 0 && (
                        <span className="mt-1 flex max-w-52 items-start gap-1 text-xs leading-snug text-status-late">
                          <AlertTriangle className="mt-0.5 size-3 shrink-0" />
                          {notes.join(" · ")}
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Button asChild variant="ghost" size="icon-sm" aria-label={`Ver ponches de ${e.first_name}`}>
                        <Link href={`/ponches?fecha=${day}&q=${encodeURIComponent(e.code)}`}>
                          <Fingerprint />
                        </Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
              {list.length === 0 && (
                <TableRow>
                  <TableCell colSpan={8} className="py-10 text-center text-brand-muted">
                    {(rows ?? []).length === 0
                      ? "No hay asistencia para este día. Asigna turnos a los empleados en la pestaña Turnos para ver ausencias y tardanzas."
                      : "Ningún empleado coincide con el filtro."}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
