import "server-only";
import { computeEmployee, type DayResult, type ShiftDef } from "@/lib/engine/attendance";
import { rulesFromRows } from "@/lib/engine/rules";
import { addDays, parseTime, weekStartOf } from "@/lib/engine/time";
import { APP_TZ, todayInTz } from "@/lib/format";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/database.types";

type Admin = ReturnType<typeof createAdminClient>;
type AttendanceInsert = Database["public"]["Tables"]["attendance_days"]["Insert"];

const PAGE = 1000;

/** Lee todas las páginas de una consulta (PostgREST devuelve como máximo 1000 filas). */
export async function fetchAll<T>(query: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await query(from, from + PAGE - 1);
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) return out;
  }
}

export type RecomputeScope = {
  companyId: string;
  from: string;
  to: string;
  employeeIds?: string[];
  branchId?: string;
};

/**
 * Recalcula y guarda la asistencia de [from, to] para una empresa (o algunos empleados).
 *
 * Usa la service role: QUIEN LLAMA debe haber verificado los permisos antes. Los días
 * bloqueados (incluidos en una nómina aprobada) no se tocan. Las horas extra dependen de
 * la semana completa, así que conviene pasar desde el inicio de la semana afectada.
 */
export async function recomputeAttendance(scope: RecomputeScope, admin: Admin = createAdminClient()) {
  const { companyId, from, to } = scope;

  const [{ data: company }, { data: ruleRows }] = await Promise.all([
    admin.from("companies").select("timezone, punch_lunch").eq("id", companyId).single(),
    admin.from("labor_rules").select("key, value").eq("company_id", companyId),
  ]);
  if (!company) throw new Error("Empresa no encontrada");
  const { rules } = rulesFromRows(ruleRows ?? []);
  const tz = company.timezone;

  let empQuery = admin
    .from("employees")
    .select("id, branch_id, hire_date, termination_date, status")
    .eq("company_id", companyId)
    .lte("hire_date", to);
  if (scope.employeeIds) empQuery = empQuery.in("id", scope.employeeIds);
  if (scope.branchId) empQuery = empQuery.eq("branch_id", scope.branchId);
  const { data: employees, error: empError } = await empQuery;
  if (empError) throw empError;
  const relevant = (employees ?? []).filter((e) => e.status === "active" || (e.termination_date && e.termination_date >= from));
  if (relevant.length === 0) return { saved: 0, removed: 0 };
  const ids = relevant.map((e) => e.id);

  // Margen para turnos nocturnos y para completar las semanas de las horas extra
  const loadFrom = addDays(weekStartOf(from, rules.week_start), -1);
  const loadTo = addDays(to, 2);
  const isoFrom = new Date(Date.parse(`${loadFrom}T00:00:00Z`) - 14 * 3600_000).toISOString();
  const isoTo = new Date(Date.parse(`${loadTo}T00:00:00Z`) + 14 * 3600_000).toISOString();

  const [punches, assignments, leaves, holidays, locked] = await Promise.all([
    fetchAll((a, b) =>
      admin
        .from("punches")
        .select("employee_id, type, punched_at")
        .eq("company_id", companyId)
        .in("employee_id", ids)
        .eq("voided", false)
        .gte("punched_at", isoFrom)
        .lt("punched_at", isoTo)
        .order("punched_at")
        .range(a, b),
    ),
    fetchAll((a, b) =>
      admin
        .from("employee_shifts")
        .select("employee_id, valid_from, valid_to, shifts(id, start_time, end_time, days_of_week, late_tolerance_min, early_leave_tolerance_min, lunch_minutes, lunch_paid)")
        .eq("company_id", companyId)
        .in("employee_id", ids)
        .lte("valid_from", loadTo)
        .or(`valid_to.is.null,valid_to.gte.${loadFrom}`)
        .range(a, b),
    ),
    fetchAll((a, b) =>
      admin
        .from("leaves")
        .select("id, employee_id, start_date, end_date, paid")
        .eq("company_id", companyId)
        .in("employee_id", ids)
        .lte("start_date", loadTo)
        .gte("end_date", loadFrom)
        .range(a, b),
    ),
    admin
      .from("holidays")
      .select("id, company_id, date, name")
      .or(`company_id.is.null,company_id.eq.${companyId}`)
      .gte("date", loadFrom)
      .lte("date", loadTo)
      .then((r) => r.data ?? []),
    fetchAll((a, b) =>
      admin
        .from("attendance_days")
        .select("employee_id, work_date")
        .eq("company_id", companyId)
        .in("employee_id", ids)
        .eq("locked", true)
        .gte("work_date", from)
        .lte("work_date", to)
        .range(a, b),
    ),
  ]);

  // Un feriado propio de la empresa reemplaza al nacional de la misma fecha
  const holidayByDate = new Map<string, (typeof holidays)[number]>();
  for (const h of holidays) {
    if (!holidayByDate.has(h.date) || h.company_id) holidayByDate.set(h.date, h);
  }
  const holidayList = [...holidayByDate.values()].map((h) => ({ id: h.id, date: h.date, name: h.name }));
  const lockedKeys = new Set(locked.map((l) => `${l.employee_id}|${l.work_date}`));

  const group = <T extends { employee_id: string }>(rows: T[]) => {
    const m = new Map<string, T[]>();
    for (const r of rows) m.set(r.employee_id, [...(m.get(r.employee_id) ?? []), r]);
    return m;
  };
  const punchesBy = group(punches);
  const assignBy = group(assignments);
  const leavesBy = group(leaves);
  const now = Date.now();

  const rows: AttendanceInsert[] = [];
  for (const e of relevant) {
    const empTo = e.termination_date && e.termination_date < to ? e.termination_date : to;
    if (empTo < from) continue;
    const days: DayResult[] = computeEmployee(
      {
        hireDate: e.hire_date,
        punches: (punchesBy.get(e.id) ?? []).map((p) => ({ at: Date.parse(p.punched_at), type: p.type })),
        assignments: (assignBy.get(e.id) ?? [])
          .filter((a) => a.shifts)
          .map((a) => ({ from: a.valid_from, to: a.valid_to, shift: toShiftDef(a.shifts!) })),
        leaves: (leavesBy.get(e.id) ?? []).map((l) => ({ id: l.id, start: l.start_date, end: l.end_date, paid: l.paid })),
        holidays: holidayList,
      },
      { rules, punchLunch: company.punch_lunch, from, to: empTo, now, tz },
    );
    for (const d of days) {
      if (lockedKeys.has(`${e.id}|${d.date}`)) continue;
      rows.push({
        company_id: companyId,
        branch_id: e.branch_id,
        employee_id: e.id,
        work_date: d.date,
        shift_id: d.shiftId,
        scheduled_min: d.scheduledMin,
        first_in: d.firstIn,
        last_out: d.lastOut,
        worked_min: d.workedMin,
        regular_min: d.regularMin,
        ot_tier1_min: d.otTier1Min,
        ot_tier2_min: d.otTier2Min,
        night_min: d.nightMin,
        holiday_min: d.holidayMin,
        rest_day_min: d.restDayMin,
        late_min: d.lateMin,
        early_leave_min: d.earlyLeaveMin,
        lunch_min: d.lunchMin,
        status: d.status,
        leave_id: d.leaveId,
        holiday_id: d.holidayId,
        issues: d.open ? [...d.issues, "Jornada en curso"] : d.issues,
        computed_at: new Date(now).toISOString(),
        locked: false,
      });
    }
  }

  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await admin.from("attendance_days").upsert(rows.slice(i, i + 500), { onConflict: "employee_id,work_date" });
    if (error) throw error;
  }

  // Días que ya no tienen nada (p. ej. se anuló el único ponche de un día sin turno)
  const keep = new Set(rows.map((r) => `${r.employee_id}|${r.work_date}`));
  const existing = await fetchAll((a, b) =>
    admin
      .from("attendance_days")
      .select("id, employee_id, work_date")
      .eq("company_id", companyId)
      .in("employee_id", ids)
      .eq("locked", false)
      .gte("work_date", from)
      .lte("work_date", to)
      .range(a, b),
  );
  const stale = existing.filter((r) => !keep.has(`${r.employee_id}|${r.work_date}`)).map((r) => r.id);
  for (let i = 0; i < stale.length; i += 200) {
    await admin.from("attendance_days").delete().in("id", stale.slice(i, i + 200));
  }
  return { saved: rows.length, removed: stale.length };
}

function toShiftDef(s: {
  id: string;
  start_time: string;
  end_time: string;
  days_of_week: number[];
  late_tolerance_min: number;
  early_leave_tolerance_min: number;
  lunch_minutes: number;
  lunch_paid: boolean;
}): ShiftDef {
  return {
    id: s.id,
    startMin: parseTime(s.start_time),
    endMin: parseTime(s.end_time),
    days: s.days_of_week,
    lateToleranceMin: s.late_tolerance_min,
    earlyLeaveToleranceMin: s.early_leave_tolerance_min,
    lunchMinutes: s.lunch_minutes,
    lunchPaid: s.lunch_paid,
  };
}

/**
 * Recalcula lo que afecta un cambio en la fecha `date` de un empleado: desde el día anterior
 * (un ponche de madrugada puede ser del turno de ayer) hasta el resto de esa semana, sin pasar
 * de hoy (las horas extra de los días siguientes dependen de las anteriores).
 * Nunca lanza: si falla, se registra y la asistencia se puede recalcular desde el panel.
 */
export async function recomputeAround(companyId: string, employeeIds: string[], date: string, tz = APP_TZ) {
  try {
    const today = todayInTz(tz);
    const end = addDays(date, 6);
    await recomputeAttendance({ companyId, employeeIds, from: addDays(date, -1), to: end < today ? end : today });
  } catch (e) {
    console.error("No se pudo recalcular la asistencia", e);
  }
}

/** Fecha local ("YYYY-MM-DD") de un instante ISO en la zona de la empresa */
export function localDateOf(iso: string, tz = APP_TZ): string {
  return todayInTz(tz, new Date(iso));
}

/**
 * Recalcula la asistencia afectada por un ponche (nuevo, corregido o anulado).
 * `previousAt`: hora anterior del ponche si se movió de fecha, para recalcular también ese día.
 */
export async function recomputeForPunch(punchId: string, previousAt?: string | null) {
  const admin = createAdminClient();
  const { data: p } = await admin
    .from("punches")
    .select("company_id, employee_id, punched_at, companies(timezone)")
    .eq("id", punchId)
    .single();
  if (!p) return;
  const tz = p.companies?.timezone ?? APP_TZ;
  const dates = [localDateOf(p.punched_at, tz)];
  if (previousAt) dates.push(localDateOf(previousAt, tz));
  await recomputeAround(p.company_id, [p.employee_id], dates.sort()[0], tz);
}
