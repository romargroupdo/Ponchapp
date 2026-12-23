import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { fetchAll, recomputeAttendance } from "@/lib/attendance/recompute";
import { rulesFromRows } from "@/lib/engine/rules";
import { weekStartOf } from "@/lib/engine/time";
import { computeProduction, type GoalDef } from "@/lib/engine/production";
import { computePayroll, type Frequency, type PayLine } from "@/lib/engine/payroll";
import type { Database } from "@/lib/supabase/database.types";

type ItemInsert = Database["public"]["Tables"]["payroll_items"]["Insert"];
type LineInsert = Database["public"]["Tables"]["payroll_item_lines"]["Insert"];

const pesos = (cents: number) => cents / 100;

export type RunTotals = {
  employees: number;
  gross: number;
  sfs: number;
  afp: number;
  isr: number;
  loans: number;
  other: number;
  deductions: number;
  net: number;
  warnings: number;
  skipped: number;
};

type Scope = {
  companyId: string;
  branchId: string | null;
  from: string;
  to: string;
  frequency: Frequency;
  /** null = vista previa: sin ajustes manuales, que son de una nómina concreta */
  runId: string | null;
  /** Días que no se cuentan porque ya están en otra nómina (solo la vista previa) */
  skipDay?: (employeeId: string, date: string) => boolean;
};

/** Hace las cuentas de cada empleado del período, sin guardar nada (salvo la asistencia recalculada). */
async function computeEmployees(scope: Scope, admin: ReturnType<typeof createAdminClient>) {
  const { companyId, branchId, from, to, frequency, runId } = scope;
  const { data: ruleRows } = await admin.from("labor_rules").select("key, value").eq("company_id", companyId);
  const { rules } = rulesFromRows(ruleRows ?? []);

  // La asistencia se recalcula desde el inicio de la semana (las extras son semanales)
  await recomputeAttendance({ companyId, from: weekStartOf(from, rules.week_start), to, branchId: branchId ?? undefined }, admin);

  let empQuery = admin
    .from("employees")
    .select(
      "id, branch_id, department_id, code, first_name, last_name, photo_path, cedula, status, hire_date, termination_date, position:positions(name), branch:branches(name), compensation:employee_compensation(pay_type, hourly_rate, bank_account_type, bank_account_last4, bank:banks(name))",
    )
    .eq("company_id", companyId)
    .lte("hire_date", to);
  if (branchId) empQuery = empQuery.eq("branch_id", branchId);
  const { data: allEmployees, error: empError } = await empQuery;
  if (empError) throw empError;
  const employees = (allEmployees ?? []).filter((e) => e.status === "active" || (e.termination_date && e.termination_date >= from));
  const ids = employees.map((e) => e.id);
  if (ids.length === 0) return { rows: [], rules };

  const [allDays, allEntries, goalRows, concepts, adjustments, loans, leaves, holidays] = await Promise.all([
    fetchAll((a, b) =>
      admin
        .from("attendance_days")
        .select("employee_id, work_date, status, scheduled_min, worked_min, lunch_min, regular_min, ot_tier1_min, ot_tier2_min, night_min, holiday_min, rest_day_min, leave_id, holiday_id, payroll_run_id")
        .in("employee_id", ids)
        .gte("work_date", from)
        .lte("work_date", to)
        .range(a, b),
    ),
    fetchAll((a, b) =>
      admin.from("production_entries").select("employee_id, item_id, work_date, quantity, amount").in("employee_id", ids).gte("work_date", from).lte("work_date", to).range(a, b),
    ),
    admin.from("production_goals").select("*").eq("company_id", companyId).then((r) => r.data ?? []),
    admin
      .from("employee_concepts")
      .select("employee_id, amount, concept:pay_concepts(code, name, kind, affects_tss, affects_isr, active)")
      .in("employee_id", ids)
      .lte("valid_from", to)
      .or(`valid_to.is.null,valid_to.gte.${from}`)
      .then((r) => r.data ?? []),
    runId ? admin.from("payroll_adjustments").select("*").eq("run_id", runId).order("created_at").then((r) => r.data ?? []) : [],
    admin
      .from("loans")
      .select("id, employee_id, kind, installment_amount, balance, start_date, note")
      .in("employee_id", ids)
      .eq("status", "active")
      .gt("balance", 0)
      .lte("start_date", to)
      .order("start_date")
      .then((r) => r.data ?? []),
    admin.from("leaves").select("id, paid").eq("company_id", companyId).lte("start_date", to).gte("end_date", from).then((r) => r.data ?? []),
    admin.from("holidays").select("id, surcharge_pct").lte("date", to).gte("date", from).then((r) => r.data ?? []),
  ]);

  const skip = scope.skipDay ?? (() => false);
  const days = allDays.filter((d) => !skip(d.employee_id, d.work_date));
  const entries = allEntries.filter((e) => !skip(e.employee_id, e.work_date));
  const paidLeave = new Set(leaves.filter((l) => l.paid).map((l) => l.id));
  const holidayPct = new Map(holidays.map((h) => [h.id, h.surcharge_pct === null ? null : Number(h.surcharge_pct)]));
  const goals: GoalDef[] = goalRows.map((g) => ({
    id: g.id,
    itemId: g.item_id,
    employeeId: g.employee_id,
    departmentId: g.department_id,
    dailyTargetQty: Number(g.daily_target_qty),
    bonusType: g.bonus_type,
    bonusValue: Number(g.bonus_value),
    validFrom: g.valid_from,
    validTo: g.valid_to,
    active: g.active,
  }));
  const production = computeProduction(
    entries.map((e) => ({ employeeId: e.employee_id, itemId: e.item_id, date: e.work_date, quantity: Number(e.quantity), amount: Number(e.amount) })),
    goals,
    new Map(employees.map((e) => [e.id, e.department_id])),
  );

  const rows = employees.map((emp) => {
    const comp = emp.compensation;
    const payType = comp?.pay_type ?? "hourly";
    const rate = Number(comp?.hourly_rate ?? 0);
    const myDays = days.filter((d) => d.employee_id === emp.id);
    const sum = (k: "regular_min" | "ot_tier1_min" | "ot_tier2_min" | "night_min" | "rest_day_min") => myDays.reduce((a, d) => a + d[k], 0);
    const holidayGroups = new Map<number, number>();
    for (const d of myDays) {
      if (d.holiday_min <= 0) continue;
      const p = (d.holiday_id ? holidayPct.get(d.holiday_id) : null) ?? rules.holiday_surcharge_pct;
      holidayGroups.set(p, (holidayGroups.get(p) ?? 0) + d.holiday_min);
    }
    const paidLeaveMin = myDays.filter((d) => d.status === "excused" && d.leave_id && paidLeave.has(d.leave_id)).reduce((a, d) => a + d.scheduled_min, 0);
    const myProd = production.filter((p) => p.employeeId === emp.id);
    const productionCents = myProd.reduce((a, p) => a + p.amountCents, 0);
    const bonusCents = myProd.reduce((a, p) => a + p.bonusCents, 0);

    const myConcepts = concepts.filter((c) => c.employee_id === emp.id && c.concept?.active);
    const myAdjustments = adjustments.filter((a) => a.employee_id === emp.id);
    const myLoans = loans.filter((l) => l.employee_id === emp.id);

    const minutes = {
      regular: sum("regular_min"),
      ot1: sum("ot_tier1_min"),
      ot2: sum("ot_tier2_min"),
      night: sum("night_min"),
      restDay: sum("rest_day_min"),
      paidLeave: paidLeaveMin,
    };
    const result = computePayroll({
      frequency,
      payType,
      hourlyRate: rate,
      minutes,
      holidays: [...holidayGroups].map(([pct, m]) => ({ pct, minutes: m })),
      productionCents,
      bonusCents,
      incomes: [
        ...myConcepts
          .filter((c) => c.concept!.kind === "income")
          .map((c) => ({ code: c.concept!.code, description: c.concept!.name, amountCents: Math.round(Number(c.amount) * 100), affectsTss: c.concept!.affects_tss, affectsIsr: c.concept!.affects_isr })),
        ...myAdjustments
          .filter((a) => a.kind === "income")
          .map((a) => ({ code: "AJUSTE", description: a.description, amountCents: Math.round(Number(a.amount) * 100), affectsTss: a.affects_tss, affectsIsr: a.affects_isr })),
      ],
      deductions: [
        ...myConcepts.filter((c) => c.concept!.kind === "deduction").map((c) => ({ code: c.concept!.code, description: c.concept!.name, amountCents: Math.round(Number(c.amount) * 100) })),
        ...myAdjustments.filter((a) => a.kind === "deduction").map((a) => ({ code: "AJUSTE", description: a.description, amountCents: Math.round(Number(a.amount) * 100) })),
      ],
      loans: myLoans.map((l) => ({
        id: l.id,
        kind: l.kind,
        description: l.kind === "advance" ? `Avance de salario${l.note ? ` (${l.note})` : ""}` : `Préstamo${l.note ? ` (${l.note})` : ""}`,
        installmentCents: Math.round(Number(l.installment_amount) * 100),
        balanceCents: Math.round(Number(l.balance) * 100),
      })),
      rules,
    });

    const warnings = [...result.warnings];
    const incomplete = myDays.filter((d) => d.status === "incomplete").length;
    if (incomplete) warnings.unshift(`${incomplete} día(s) con ponches incompletos: corrígelos antes de aprobar`);
    const absent = myDays.filter((d) => d.status === "absent").length;
    if (absent) warnings.push(`${absent} ausencia(s) sin excusa en el período`);
    if (payType === "hourly" && productionCents > 0) warnings.push("Tiene producción registrada pero cobra por hora: la producción no se pagó");
    if (payType !== "piece" && rate === 0 && minutes.regular > 0) warnings.push("No tiene tarifa por hora: sus horas salen en RD$0");
    if (myDays.some((d) => d.payroll_run_id && d.payroll_run_id !== runId)) warnings.push("Parte de su asistencia ya está en otra nómina aprobada");

    return {
      emp,
      payType,
      rate,
      minutes,
      holidayMin: [...holidayGroups.values()].reduce((a, b) => a + b, 0),
      workedMin: myDays.reduce((a, d) => a + d.worked_min, 0),
      lunchMin: myDays.reduce((a, d) => a + d.lunch_min, 0),
      productionCents,
      bonusCents,
      result,
      warnings,
    };
  });
  return { rows, rules };
}

/**
 * Lo que lleva ganado cada empleado en [from, to], sin crear una nómina.
 * Usa la service role: QUIEN LLAMA debe haber verificado que el usuario es admin de la empresa.
 */
export async function previewPayroll(scope: Omit<Scope, "runId" | "branchId">) {
  const { rows } = await computeEmployees({ ...scope, runId: null, branchId: null }, createAdminClient());
  return rows;
}

/**
 * Calcula (o recalcula) todos los volantes de una nómina en borrador o revisión.
 *
 * Usa la service role: QUIEN LLAMA debe haber verificado que el usuario es admin de la
 * empresa de la nómina. Reemplaza los volantes anteriores; los ajustes manuales se conservan.
 */
export async function generatePayroll(runId: string, companyId: string): Promise<RunTotals> {
  const admin = createAdminClient();
  const { data: run, error: runError } = await admin.from("payroll_runs").select("*").eq("id", runId).eq("company_id", companyId).single();
  if (runError || !run) throw new Error("Nómina no encontrada");
  if (run.status !== "draft" && run.status !== "review") throw new Error("Solo se calcula una nómina en borrador o revisión");
  const { period_start: from, period_end: to } = run;
  const frequency = run.frequency as Frequency;

  const { rows, rules } = await computeEmployees({ companyId, branchId: run.branch_id, from, to, frequency, runId }, admin);
  if (rows.length === 0) throw new Error("No hay empleados en esa sucursal para el período");

  const items: ItemInsert[] = [];
  const linesByEmployee = new Map<string, PayLine[]>();
  let skipped = 0;

  for (const { emp, payType, rate, minutes, holidayMin, productionCents, bonusCents, result, warnings } of rows) {
    const comp = emp.compensation;
    // Sin ingresos en el período: no se genera volante (y sus préstamos esperan a la próxima)
    if (result.grossCents === 0) {
      skipped++;
      continue;
    }

    items.push({
      run_id: runId,
      company_id: companyId,
      employee_id: emp.id,
      branch_id: emp.branch_id,
      pay_type: payType,
      hourly_rate: rate,
      regular_min: minutes.regular,
      ot1_min: minutes.ot1,
      ot2_min: minutes.ot2,
      night_min: minutes.night,
      holiday_min: holidayMin,
      rest_day_min: minutes.restDay,
      paid_leave_min: minutes.paidLeave,
      production_amount: payType === "hourly" ? 0 : pesos(productionCents),
      bonus_amount: payType === "hourly" ? 0 : pesos(bonusCents),
      gross: pesos(result.grossCents),
      tss_base: pesos(result.tssBaseCents),
      isr_base: pesos(result.isrBaseCents),
      tss_sfs: pesos(result.sfsCents),
      tss_afp: pesos(result.afpCents),
      isr: pesos(result.isrCents),
      loan_deductions: pesos(result.loanCents),
      other_deductions: pesos(result.otherDeductionCents),
      total_deductions: pesos(result.totalDeductionCents),
      net: pesos(result.netCents),
      warnings,
      employee_snapshot: {
        name: `${emp.first_name} ${emp.last_name}`,
        code: emp.code,
        cedula: emp.cedula,
        position: emp.position?.name ?? null,
        branch: emp.branch?.name ?? null,
        bank: comp?.bank?.name ?? null,
        account_type: comp?.bank_account_type ?? null,
        account_last4: comp?.bank_account_last4 ?? null,
      },
    });
    linesByEmployee.set(emp.id, result.lines);
  }

  // Reemplaza los volantes (los ajustes viven en su propia tabla y se conservan)
  const { error: delError } = await admin.from("payroll_items").delete().eq("run_id", runId);
  if (delError) throw delError;
  for (let i = 0; i < items.length; i += 200) {
    const chunk = items.slice(i, i + 200);
    const { data: inserted, error } = await admin.from("payroll_items").insert(chunk).select("id, employee_id");
    if (error) throw error;
    const lines: LineInsert[] = (inserted ?? []).flatMap((it) =>
      (linesByEmployee.get(it.employee_id) ?? []).map((l, sort) => ({
        item_id: it.id,
        run_id: runId,
        company_id: companyId,
        kind: l.kind,
        code: l.code,
        description: l.description,
        quantity: l.quantity,
        rate: l.rate,
        amount: pesos(l.amountCents),
        loan_id: l.loanId ?? null,
        sort,
      })),
    );
    for (let j = 0; j < lines.length; j += 1000) {
      const { error: lineError } = await admin.from("payroll_item_lines").insert(lines.slice(j, j + 1000));
      if (lineError) throw lineError;
    }
  }

  const cents = (k: keyof ItemInsert) => items.reduce((a, it) => a + Math.round(Number(it[k] ?? 0) * 100), 0);
  const totals: RunTotals = {
    employees: items.length,
    gross: pesos(cents("gross")),
    sfs: pesos(cents("tss_sfs")),
    afp: pesos(cents("tss_afp")),
    isr: pesos(cents("isr")),
    loans: pesos(cents("loan_deductions")),
    other: pesos(cents("other_deductions")),
    deductions: pesos(cents("total_deductions")),
    net: pesos(cents("net")),
    warnings: items.reduce((a, it) => a + (it.warnings?.length ? 1 : 0), 0),
    skipped,
  };
  const { error: updError } = await admin
    .from("payroll_runs")
    .update({ totals, rules_snapshot: rules, generated_at: new Date().toISOString() })
    .eq("id", runId);
  if (updError) throw updError;
  return totals;
}
