import "server-only";
import type { AuthContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { ensureAttendance } from "@/lib/attendance/fresh";
import { fetchAll } from "@/lib/attendance/recompute";
import { loadProduction } from "@/lib/production/data";
import { fromCents } from "@/lib/engine/production";
import { dayRangeUtc, formatDate, formatInTz } from "@/lib/format";
import { PUNCH_SOURCE_LABEL, PUNCH_TYPE_LABEL, type PunchType } from "@/lib/kiosk/labels";
import {
  REPORT_INFO,
  REPORT_MAX_ROWS,
  computeTotals,
  validateRange,
  type Report,
  type ReportColumn,
  type ReportKind,
  type ReportRow,
} from "./types";

export type ReportParams = { kind: ReportKind; from: string; to: string; branchId?: string };
export type ReportResult = { ok: true; report: Report } | { ok: false; error: string; status: number };

type Supabase = Awaited<ReturnType<typeof createClient>>;
type Scope = { ctx: AuthContext; supabase: Supabase; from: string; to: string; branchIds: string[] | null };

const byName = (a: ReportRow, b: ReportRow) => String(a.employee).localeCompare(String(b.employee), "es");

/**
 * Arma un reporte con los permisos del usuario: corre con su sesión (RLS) y además
 * limita al supervisor a sus sucursales y le oculta los montos (decisión D4).
 */
export async function buildReport(ctx: AuthContext, params: ReportParams): Promise<ReportResult> {
  const info = REPORT_INFO[params.kind];
  if (ctx.role === "employee") return { ok: false, error: "No autorizado", status: 403 };
  if (info.adminOnly && ctx.role !== "admin") return { ok: false, error: "Este reporte es solo para administradores", status: 403 };
  const rangeError = validateRange(params.kind, params.from, params.to);
  if (rangeError) return { ok: false, error: rangeError, status: 400 };

  let branchIds: string[] | null = ctx.branchIds;
  if (params.branchId) {
    if (ctx.branchIds && !ctx.branchIds.includes(params.branchId)) return { ok: false, error: "No tienes acceso a esa sucursal", status: 403 };
    branchIds = [params.branchId];
  }
  const supabase = await createClient();
  const scope: Scope = { ctx, supabase, from: params.from, to: params.to, branchIds };

  let branchLabel = "Todas las sucursales";
  if (branchIds) {
    const { data } = await supabase.from("branches").select("name").in("id", branchIds).order("name");
    branchLabel = (data ?? []).map((b) => b.name).join(", ") || "Sin sucursal";
  }

  const built =
    params.kind === "asistencia"
      ? await attendanceReport(scope)
      : params.kind === "ponches"
        ? await punchesReport(scope)
        : params.kind === "produccion"
          ? await productionReport(scope)
          : await payrollReport(scope);

  const truncated = built.rows.length > REPORT_MAX_ROWS;
  const rows = truncated ? built.rows.slice(0, REPORT_MAX_ROWS) : built.rows;
  return {
    ok: true,
    report: {
      kind: params.kind,
      title: info.label,
      subtitle: `${ctx.company.name} · ${formatDate(params.from)} al ${formatDate(params.to)} · ${branchLabel}`,
      columns: built.columns,
      rows,
      totals: computeTotals(built.columns, rows),
      truncated,
      generatedAt: new Date().toISOString(),
    },
  };
}

// ─── Asistencia ──────────────────────────────────────────────────────────────

async function attendanceReport({ ctx, supabase, from, to, branchIds }: Scope) {
  await ensureAttendance(ctx, from, to);
  const rows = await fetchAll((a, b) => {
    let q = supabase
      .from("attendance_days")
      .select(
        "employee_id, status, worked_min, regular_min, ot_tier1_min, ot_tier2_min, night_min, holiday_min, late_min, employee:employees!inner(first_name, last_name, code), branch:branches(name)",
      )
      .eq("company_id", ctx.company.id)
      .gte("work_date", from)
      .lte("work_date", to)
      .order("employee_id")
      .order("work_date")
      .range(a, b);
    if (branchIds) q = q.in("branch_id", branchIds);
    return q;
  });

  const byEmployee = new Map<string, ReportRow>();
  for (const d of rows) {
    const r =
      byEmployee.get(d.employee_id) ??
      ({
        code: d.employee.code,
        employee: `${d.employee.first_name} ${d.employee.last_name}`,
        branch: d.branch?.name ?? "",
        worked_days: 0,
        late_days: 0,
        late_min: 0,
        absent: 0,
        excused: 0,
        incomplete: 0,
        worked_min: 0,
        regular_min: 0,
        ot1_min: 0,
        ot2_min: 0,
        night_min: 0,
        holiday_min: 0,
      } satisfies ReportRow);
    const add = (k: string, v: number) => (r[k] = Number(r[k]) + v);
    if (d.status === "present" || d.status === "late") add("worked_days", 1);
    if (d.status === "late") add("late_days", 1);
    if (d.status === "absent") add("absent", 1);
    if (d.status === "excused") add("excused", 1);
    if (d.status === "incomplete") add("incomplete", 1);
    add("late_min", d.late_min);
    add("worked_min", d.worked_min);
    add("regular_min", d.regular_min);
    add("ot1_min", d.ot_tier1_min);
    add("ot2_min", d.ot_tier2_min);
    add("night_min", d.night_min);
    add("holiday_min", d.holiday_min);
    byEmployee.set(d.employee_id, r);
  }

  const columns: ReportColumn[] = [
    { key: "code", label: "Código", kind: "text" },
    { key: "employee", label: "Empleado", kind: "text" },
    { key: "branch", label: "Sucursal", kind: "text" },
    { key: "worked_days", label: "Días trabajados", kind: "int", total: true },
    { key: "late_days", label: "Tardanzas", kind: "int", total: true },
    { key: "late_min", label: "Tiempo tarde", kind: "hours", total: true },
    { key: "absent", label: "Ausencias", kind: "int", total: true },
    { key: "excused", label: "Excusados", kind: "int", total: true },
    { key: "incomplete", label: "Incompletos", kind: "int", total: true },
    { key: "worked_min", label: "Horas trabajadas", kind: "hours", total: true },
    { key: "regular_min", label: "Normales", kind: "hours", total: true },
    { key: "ot1_min", label: "Extra tramo 1", kind: "hours", total: true },
    { key: "ot2_min", label: "Extra tramo 2", kind: "hours", total: true },
    { key: "night_min", label: "Nocturnas", kind: "hours", total: true },
    { key: "holiday_min", label: "Feriado", kind: "hours", total: true },
  ];
  return { columns, rows: [...byEmployee.values()].sort(byName) };
}

// ─── Ponches ─────────────────────────────────────────────────────────────────

async function punchesReport({ ctx, supabase, from, to, branchIds }: Scope) {
  const start = dayRangeUtc(from).from;
  const end = dayRangeUtc(to).to;
  const rows = await fetchAll((a, b) => {
    let q = supabase
      .from("punches")
      .select("punched_at, type, source, needs_review, voided, employee:employees!inner(first_name, last_name, code), branch:branches(name)")
      .eq("company_id", ctx.company.id)
      .gte("punched_at", start)
      .lt("punched_at", end)
      .order("punched_at")
      .range(a, b);
    if (branchIds) q = q.in("branch_id", branchIds);
    return q;
  });
  const columns: ReportColumn[] = [
    { key: "date", label: "Fecha", kind: "text" },
    { key: "time", label: "Hora", kind: "text" },
    { key: "code", label: "Código", kind: "text" },
    { key: "employee", label: "Empleado", kind: "text" },
    { key: "branch", label: "Sucursal", kind: "text" },
    { key: "type", label: "Tipo", kind: "text" },
    { key: "source", label: "Forma", kind: "text" },
    { key: "status", label: "Estado", kind: "text" },
  ];
  return {
    columns,
    rows: rows.map((p) => ({
      date: formatInTz(p.punched_at, "yyyy-MM-dd"),
      time: formatInTz(p.punched_at, "h:mm a"),
      code: p.employee.code,
      employee: `${p.employee.first_name} ${p.employee.last_name}`,
      branch: p.branch?.name ?? "",
      type: PUNCH_TYPE_LABEL[p.type as PunchType],
      source: PUNCH_SOURCE_LABEL[p.source],
      status: p.voided ? "Anulado" : p.needs_review ? "Para revisar" : "Válido",
    })),
  };
}

// ─── Producción ──────────────────────────────────────────────────────────────

async function productionReport({ ctx, from, to, branchIds }: Scope) {
  const showMoney = ctx.role === "admin";
  // loadProduction filtra por una sucursal; para varias (supervisor) se combinan
  const parts = branchIds ? await Promise.all(branchIds.map((b) => loadProduction(ctx, from, to, { branchId: b }))) : [await loadProduction(ctx, from, to)];
  const items = new Map(parts.flatMap((p) => p.items).map((i) => [i.id, i]));
  const employees = new Map(parts.flatMap((p) => [...p.employees]));

  type Acc = { employeeId: string; itemId: string; quantity: number; amountCents: number; bonusCents: number; goalDays: number; metDays: number };
  const acc = new Map<string, Acc>();
  for (const r of parts.flatMap((p) => p.results)) {
    const key = `${r.employeeId}|${r.itemId}`;
    const a = acc.get(key) ?? { employeeId: r.employeeId, itemId: r.itemId, quantity: 0, amountCents: 0, bonusCents: 0, goalDays: 0, metDays: 0 };
    a.quantity = Math.round((a.quantity + r.quantity) * 1000) / 1000;
    a.amountCents += r.amountCents;
    a.bonusCents += r.bonusCents;
    if (r.goal) a.goalDays += 1;
    if (r.met) a.metDays += 1;
    acc.set(key, a);
  }

  const columns: ReportColumn[] = [
    { key: "code", label: "Código", kind: "text" },
    { key: "employee", label: "Empleado", kind: "text" },
    { key: "item", label: "Producto", kind: "text" },
    { key: "unit", label: "Unidad", kind: "text" },
    { key: "quantity", label: "Cantidad", kind: "decimal" },
    { key: "goal_days", label: "Días con meta", kind: "int", total: true },
    { key: "met_days", label: "Metas cumplidas", kind: "int", total: true },
  ];
  if (showMoney) {
    columns.push({ key: "amount", label: "Monto", kind: "money", total: true }, { key: "bonus", label: "Bono", kind: "money", total: true });
  }
  const rows = [...acc.values()]
    .map((a) => {
      const e = employees.get(a.employeeId);
      const item = items.get(a.itemId);
      const row: ReportRow = {
        code: e?.code ?? "",
        employee: e?.name ?? "",
        item: item ? `${item.name} (${item.code})` : "",
        unit: item?.unit ?? "",
        quantity: a.quantity,
        goal_days: a.goalDays,
        met_days: a.metDays,
      };
      if (showMoney) {
        row.amount = fromCents(a.amountCents);
        row.bonus = fromCents(a.bonusCents);
      }
      return row;
    })
    .sort((x, y) => byName(x, y) || String(x.item).localeCompare(String(y.item), "es"));
  return { columns, rows };
}

// ─── Nómina ──────────────────────────────────────────────────────────────────

async function payrollReport({ ctx, supabase, from, to, branchIds }: Scope) {
  // Nóminas aprobadas o pagadas cuyo período cae dentro del rango
  let runsQuery = supabase
    .from("payroll_runs")
    .select("id, period_start, period_end, status, branch_id")
    .eq("company_id", ctx.company.id)
    .in("status", ["approved", "paid"])
    .gte("period_start", from)
    .lte("period_end", to)
    .order("period_start");
  if (branchIds) runsQuery = runsQuery.or(`branch_id.is.null,branch_id.in.(${branchIds.join(",")})`);
  const { data: runs } = await runsQuery;
  const runById = new Map((runs ?? []).map((r) => [r.id, r]));
  const items = runs?.length
    ? await fetchAll((a, b) => {
        let q = supabase
          .from("payroll_items")
          .select("run_id, employee_id, employee_snapshot, gross, tss_sfs, tss_afp, isr, loan_deductions, other_deductions, net, employee:employees!inner(branch_id)")
          .in("run_id", runs.map((r) => r.id))
          .order("employee_id")
          .range(a, b);
        if (branchIds) q = q.in("employee.branch_id", branchIds);
        return q;
      })
    : [];
  type Snap = { name: string; code: string; branch: string | null };
  const columns: ReportColumn[] = [
    { key: "period", label: "Período", kind: "text" },
    { key: "code", label: "Código", kind: "text" },
    { key: "employee", label: "Empleado", kind: "text" },
    { key: "branch", label: "Sucursal", kind: "text" },
    { key: "gross", label: "Bruto", kind: "money", total: true },
    { key: "sfs", label: "SFS", kind: "money", total: true },
    { key: "afp", label: "AFP", kind: "money", total: true },
    { key: "isr", label: "ISR", kind: "money", total: true },
    { key: "loans", label: "Préstamos", kind: "money", total: true },
    { key: "other", label: "Otros desc.", kind: "money", total: true },
    { key: "net", label: "Neto", kind: "money", total: true },
  ];
  const rows = items
    .map((i) => {
      const run = runById.get(i.run_id)!;
      const s = i.employee_snapshot as Snap;
      return {
        period: `${run.period_start} a ${run.period_end}`,
        code: s.code,
        employee: s.name,
        branch: s.branch ?? "",
        gross: Number(i.gross),
        sfs: Number(i.tss_sfs),
        afp: Number(i.tss_afp),
        isr: Number(i.isr),
        loans: Number(i.loan_deductions),
        other: Number(i.other_deductions),
        net: Number(i.net),
      } satisfies ReportRow;
    })
    .sort((a, b) => a.period.localeCompare(b.period) || byName(a, b));
  return { columns, rows };
}
