import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { requireStaff } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { ensureAttendance } from "@/lib/attendance/fresh";
import { rulesFromRows } from "@/lib/engine/rules";
import { addDays, eachDate, weekStartOf } from "@/lib/engine/time";
import { formatInTz, todayInTz } from "@/lib/format";
import { formatHours } from "@/lib/schedules";
import { STATUS_LABEL, type AttendanceStatus } from "@/components/brand/status";
import { NativeSelect } from "@/components/forms";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { RecomputeButton } from "../recompute-button";

const CELL: Record<AttendanceStatus, string> = {
  present: "bg-status-present/15 text-status-present",
  late: "bg-status-late/15 text-status-late",
  absent: "bg-status-absent/20 text-status-absent",
  excused: "bg-status-excused/15 text-status-excused",
  holiday: "bg-status-excused/10 text-status-excused",
  rest: "bg-brand-navy/60 text-brand-muted",
  incomplete: "bg-status-late/10 text-status-late ring-1 ring-inset ring-status-late/50",
};

type Totals = { worked: number; regular: number; t1: number; t2: number; night: number; holiday: number; rest: number; lateCount: number; lateMin: number; absent: number };

export default async function WeekPage({ searchParams }: PageProps<"/horarios/semana">) {
  const ctx = await requireStaff();
  const sp = await searchParams;
  const str = (v: string | string[] | undefined) => (typeof v === "string" && v ? v : undefined);
  const supabase = await createClient();
  const { data: ruleRows } = await supabase.from("labor_rules").select("key, value").eq("company_id", ctx.company.id);
  const { rules } = rulesFromRows(ruleRows ?? []);

  const today = todayInTz();
  const raw = str(sp.semana);
  const anchor = raw && /^\d{4}-\d{2}-\d{2}$/.test(raw) && raw <= today ? raw : today;
  const start = weekStartOf(anchor, rules.week_start);
  const end = addDays(start, 6);
  const days = eachDate(start, end);
  const branch = str(sp.sucursal);

  await ensureAttendance(ctx, start, end < today ? end : today);

  let query = supabase
    .from("attendance_days")
    .select("work_date, status, worked_min, regular_min, ot_tier1_min, ot_tier2_min, night_min, holiday_min, rest_day_min, late_min, employee:employees!inner(id, first_name, last_name, code)")
    .eq("company_id", ctx.company.id)
    .gte("work_date", start)
    .lte("work_date", end)
    .limit(5000);
  if (branch) query = query.eq("branch_id", branch);
  let branchesQuery = supabase.from("branches").select("id, name").eq("company_id", ctx.company.id).order("name");
  if (ctx.branchIds) branchesQuery = branchesQuery.in("id", ctx.branchIds);
  const [{ data: rows }, { data: branches }] = await Promise.all([query, branchesQuery]);

  const byEmployee = new Map<string, { name: string; code: string; id: string; days: Map<string, NonNullable<typeof rows>[number]>; t: Totals }>();
  for (const r of rows ?? []) {
    const e = r.employee;
    let entry = byEmployee.get(e.id);
    if (!entry) {
      entry = {
        id: e.id,
        name: `${e.first_name} ${e.last_name}`,
        code: e.code,
        days: new Map(),
        t: { worked: 0, regular: 0, t1: 0, t2: 0, night: 0, holiday: 0, rest: 0, lateCount: 0, lateMin: 0, absent: 0 },
      };
      byEmployee.set(e.id, entry);
    }
    entry.days.set(r.work_date, r);
    const t = entry.t;
    t.worked += r.worked_min;
    t.regular += r.regular_min;
    t.t1 += r.ot_tier1_min;
    t.t2 += r.ot_tier2_min;
    t.night += r.night_min;
    t.holiday += r.holiday_min;
    t.rest += r.rest_day_min;
    if (r.late_min > 0) {
      t.lateCount += 1;
      t.lateMin += r.late_min;
    }
    if (r.status === "absent") t.absent += 1;
  }
  const employees = [...byEmployee.values()].sort((a, b) => a.name.localeCompare(b.name));
  const grand = employees.reduce(
    (acc, e) => {
      (Object.keys(acc) as (keyof Totals)[]).forEach((k) => (acc[k] += e.t[k]));
      return acc;
    },
    { worked: 0, regular: 0, t1: 0, t2: 0, night: 0, holiday: 0, rest: 0, lateCount: 0, lateMin: 0, absent: 0 } as Totals,
  );

  const linkFor = (semana: string) => {
    const u = new URLSearchParams({ semana });
    if (branch) u.set("sucursal", branch);
    return `/horarios/semana?${u.toString()}`;
  };
  const nextStart = addDays(start, 7);
  const th = "label-caps px-2 py-3 !text-[0.65rem] whitespace-nowrap";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button asChild variant="ghost" size="icon" aria-label="Semana anterior">
          <Link href={linkFor(addDays(start, -7))}>
            <ChevronLeft />
          </Link>
        </Button>
        <span className="font-heading text-xl font-black">
          {formatInTz(`${start}T12:00:00-04:00`, "d MMM")} – {formatInTz(`${end}T12:00:00-04:00`, "d MMM yyyy")}
        </span>
        <Button asChild variant="ghost" size="icon" aria-label="Semana siguiente" disabled={nextStart > today}>
          <Link href={nextStart > today ? linkFor(start) : linkFor(nextStart)}>
            <ChevronRight />
          </Link>
        </Button>
        <form className="ml-auto flex gap-2">
          <input type="hidden" name="semana" value={start} />
          <NativeSelect name="sucursal" defaultValue={branch ?? ""} className="w-56">
            <option value="">Todas las sucursales</option>
            {(branches ?? []).map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </NativeSelect>
          <Button type="submit" variant="secondary" className="h-10">
            Filtrar
          </Button>
          <RecomputeButton from={start} to={end < today ? end : today} />
        </form>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: "Horas normales", value: formatHours(grand.regular) },
          { label: `Extra al ${rules.overtime_tiers[0].pct} %`, value: formatHours(grand.t1), accent: grand.t1 > 0 },
          { label: `Extra al ${rules.overtime_tiers[1].pct} %`, value: formatHours(grand.t2), accent: grand.t2 > 0 },
          { label: "Ausencias", value: String(grand.absent), bad: grand.absent > 0 },
        ].map((c) => (
          <div key={c.label} className="rounded-2xl bg-brand-card p-4">
            <p className="label-caps !text-[0.65rem]">{c.label}</p>
            <p className={cn("font-heading text-3xl font-black tabular-nums", c.accent && "text-brand-yellow", c.bad && "text-status-absent")}>{c.value}</p>
          </div>
        ))}
      </div>

      <Card className="overflow-x-auto rounded-3xl p-0">
        <table className="w-full min-w-[1100px] text-sm">
          <thead>
            <tr className="border-b border-brand-line text-left">
              <th className={cn(th, "sticky left-0 bg-brand-card pl-4")}>Empleado</th>
              {days.map((d) => (
                <th key={d} className={cn(th, "text-center", d === today && "text-brand-yellow")}>
                  {formatInTz(`${d}T12:00:00-04:00`, "EEE d")}
                </th>
              ))}
              <th className={cn(th, "text-right")}>Trabajado</th>
              <th className={cn(th, "text-right")}>Normal</th>
              <th className={cn(th, "text-right")}>Ext. {rules.overtime_tiers[0].pct}%</th>
              <th className={cn(th, "text-right")}>Ext. {rules.overtime_tiers[1].pct}%</th>
              <th className={cn(th, "text-right")}>Noct.</th>
              <th className={cn(th, "text-right")}>Fer./desc.</th>
              <th className={cn(th, "pr-4 text-right")}>Tardanzas</th>
            </tr>
          </thead>
          <tbody>
            {employees.map((e) => (
              <tr key={e.id} className="border-b border-brand-line/60 last:border-0">
                <td className="sticky left-0 bg-brand-card px-2 py-2 pl-4">
                  <Link href={`/empleados/${e.id}`} className="block max-w-44 truncate font-bold hover:underline">
                    {e.name}
                  </Link>
                  <span className="text-xs text-brand-muted">{e.code}</span>
                </td>
                {days.map((d) => {
                  const r = e.days.get(d);
                  return (
                    <td key={d} className="px-1 py-2 text-center">
                      {r ? (
                        <Link
                          href={`/horarios?fecha=${d}&q=${encodeURIComponent(e.code)}`}
                          title={STATUS_LABEL[r.status]}
                          className={cn("mx-auto flex h-10 w-16 flex-col items-center justify-center rounded-xl text-xs font-black tabular-nums", CELL[r.status])}
                        >
                          {r.worked_min > 0 ? formatHours(r.worked_min) : r.status === "absent" ? "Falta" : STATUS_LABEL[r.status].slice(0, 4) + "."}
                          {r.late_min > 0 && <span className="text-[0.6rem] font-bold">tarde</span>}
                        </Link>
                      ) : (
                        <span className="text-brand-muted/40">·</span>
                      )}
                    </td>
                  );
                })}
                <td className="px-2 py-2 text-right font-bold tabular-nums">{formatHours(e.t.worked)}</td>
                <td className="px-2 py-2 text-right tabular-nums">{formatHours(e.t.regular)}</td>
                <td className={cn("px-2 py-2 text-right tabular-nums", e.t.t1 > 0 && "font-bold text-brand-yellow")}>{formatHours(e.t.t1)}</td>
                <td className={cn("px-2 py-2 text-right tabular-nums", e.t.t2 > 0 && "font-bold text-brand-yellow")}>{formatHours(e.t.t2)}</td>
                <td className="px-2 py-2 text-right tabular-nums">{formatHours(e.t.night)}</td>
                <td className="px-2 py-2 text-right tabular-nums">{formatHours(e.t.holiday + e.t.rest)}</td>
                <td className={cn("px-2 py-2 pr-4 text-right tabular-nums", e.t.lateCount > 0 && "text-status-late")}>
                  {e.t.lateCount > 0 ? `${e.t.lateCount} · ${formatHours(e.t.lateMin)}` : "—"}
                </td>
              </tr>
            ))}
            {employees.length === 0 && (
              <tr>
                <td colSpan={15} className="px-4 py-10 text-center text-brand-muted">
                  No hay asistencia en esta semana.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>
      <p className="text-xs text-brand-muted">
        Las horas extra se calculan por semana: lo que pase de {rules.weekly_max_hours} h es extra al {rules.overtime_tiers[0].pct} % hasta {rules.overtime_tiers[0].up_to_hours} h, y al{" "}
        {rules.overtime_tiers[1].pct} % después. Las horas en feriado o día de descanso se pagan con su propio recargo y no cuentan para las extras.
      </p>
    </div>
  );
}
