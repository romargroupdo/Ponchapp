"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { fromDb, fromZod, formToObject, type ActionState } from "@/lib/actions";
import { formatDate, todayInTz } from "@/lib/format";
import { isPartialPayroll, periodContaining } from "@/lib/engine/payroll";
import { generatePayroll } from "@/lib/payroll/generate";
import {
  employeeConceptSchema,
  loanSchema,
  payConceptSchema,
  payrollAdjustmentSchema,
  payrollPaymentSchema,
  payrollRunSchema,
} from "@/lib/validators";

type State = ActionState<unknown>;
type Status = "draft" | "review" | "approved" | "paid" | "voided";

function refresh(runId?: string) {
  revalidatePath("/nomina", "layout");
  if (runId) revalidatePath(`/nomina/${runId}`);
}

/** La nómina debe ser de la empresa activa (RLS ya lo exige; esto da un mensaje claro). */
async function ownRun(runId: string) {
  const ctx = await requireAdmin();
  const supabase = await createClient();
  const { data: run } = await supabase.from("payroll_runs").select("id, status, company_id, period_end, generated_at").eq("id", runId).eq("company_id", ctx.company.id).maybeSingle();
  return { ctx, supabase, run };
}

async function calculate(runId: string, companyId: string, requireSlips = false): Promise<State> {
  try {
    const t = await generatePayroll(runId, companyId);
    if (requireSlips && t.employees === 0) {
      return { ok: false, error: "Nadie tiene nada que cobrar en ese período. Revisa las fechas, los ponches y la tarifa por hora de los empleados." };
    }
    return {
      ok: true,
      message: `Nómina calculada: ${t.employees} volante${t.employees === 1 ? "" : "s"}${t.warnings ? `, ${t.warnings} con avisos` : ""}.`,
    };
  } catch (e) {
    console.error(e);
    return { ok: false, error: e instanceof Error ? e.message : "No se pudo calcular la nómina" };
  }
}

// ─── Nóminas ───────────────────────────────────────────────────────────────
export async function createRun(_prev: State, fd: FormData): Promise<State> {
  const ctx = await requireAdmin();
  const parsed = payrollRunSchema.safeParse(formToObject(fd));
  if (!parsed.success) return fromZod(parsed.error);
  const r = parsed.data;
  const supabase = await createClient();
  const { data: company } = await supabase.from("companies").select("pay_frequency").eq("id", ctx.company.id).single();
  // Se admite el período en curso (se calcula hasta hoy), pero no los que aún no empiezan
  if (r.periodEnd > periodContaining(todayInTz(), company?.pay_frequency ?? "biweekly").end) {
    return { ok: false, error: "Revisa los campos marcados.", fieldErrors: { periodEnd: ["No puede pasar del período en curso"] } };
  }
  const { data: run, error } = await supabase
    .from("payroll_runs")
    .insert({
      company_id: ctx.company.id,
      branch_id: r.branchId,
      period_start: r.periodStart,
      period_end: r.periodEnd,
      frequency: company?.pay_frequency ?? "biweekly",
      pay_date: r.payDate,
      note: r.note,
      created_by: ctx.user.id,
    })
    .select("id")
    .single();
  if (error) return fromDb(error);
  const calc = await calculate(run.id, ctx.company.id, true);
  if (!calc?.ok) {
    // Sin volantes no sirve y bloquearía esas fechas: se borra el borrador recién creado
    const { error: delError, count } = await supabase.from("payroll_runs").delete({ count: "exact" }).eq("id", run.id);
    if (delError || !count) console.error("No se pudo borrar el borrador vacío", run.id, delError);
    refresh();
    return calc;
  }
  refresh();
  redirect(`/nomina/${run.id}`);
}

/** Anula una nómina y crea otra igual en borrador (para corregir una aprobada o pagada). */
export async function voidAndRegenerate(runId: string, reason: string): Promise<State> {
  const { ctx, supabase, run } = await ownRun(runId);
  if (!run) return { ok: false, error: "Nómina no encontrada" };
  const { data: full } = await supabase.from("payroll_runs").select("*").eq("id", runId).single();
  const { error } = await supabase.rpc("transition_payroll", { p_run_id: runId, p_to: "voided", p_reason: reason });
  if (error) return fromDb(error);
  const { data: copy, error: insError } = await supabase
    .from("payroll_runs")
    .insert({
      company_id: ctx.company.id,
      branch_id: full!.branch_id,
      period_start: full!.period_start,
      period_end: full!.period_end,
      frequency: full!.frequency,
      pay_date: full!.pay_date,
      note: full!.note,
      created_by: ctx.user.id,
      replaces_run_id: runId,
    })
    .select("id")
    .single();
  if (insError) return fromDb(insError);
  // Los ajustes manuales pasan a la nueva nómina
  const { data: adjustments } = await supabase.from("payroll_adjustments").select("employee_id, concept_id, kind, description, amount, affects_tss, affects_isr").eq("run_id", runId);
  if (adjustments?.length) {
    await supabase.from("payroll_adjustments").insert(adjustments.map((a) => ({ ...a, run_id: copy.id, company_id: ctx.company.id, created_by: ctx.user.id })));
  }
  await calculate(copy.id, ctx.company.id);
  refresh(runId);
  redirect(`/nomina/${copy.id}`);
}

export async function recalculateRun(runId: string): Promise<State> {
  const { ctx, run } = await ownRun(runId);
  if (!run) return { ok: false, error: "Nómina no encontrada" };
  const r = await calculate(runId, ctx.company.id);
  refresh(runId);
  return r;
}

export async function transitionRun(runId: string, to: Status, reason?: string): Promise<State> {
  const { supabase, run } = await ownRun(runId);
  if (!run) return { ok: false, error: "Nómina no encontrada" };
  if (to === "approved" && isPartialPayroll(run.generated_at && todayInTz(undefined, new Date(run.generated_at)), run.period_end)) {
    return {
      ok: false,
      error:
        todayInTz() < run.period_end
          ? `El período termina el ${formatDate(run.period_end)}. Ese día, o después, recalcula la nómina y apruébala.`
          : "La nómina se calculó antes de que terminara el período. Recalcúlala y revísala antes de aprobar.",
    };
  }
  const { error } = await supabase.rpc("transition_payroll", { p_run_id: runId, p_to: to, p_reason: reason ?? undefined });
  if (error) return fromDb(error);
  refresh(runId);
  const msg: Record<Status, string> = {
    draft: "La nómina volvió a borrador",
    review: "Nómina enviada a revisión",
    approved: "Nómina aprobada. La asistencia y la producción del período quedaron bloqueadas.",
    paid: "Nómina marcada como pagada",
    voided: "Nómina anulada. Se desbloqueó el período y se revirtieron las cuotas de préstamos.",
  };
  return { ok: true, message: msg[to] };
}

export async function deleteRun(runId: string): Promise<State> {
  const { supabase, run } = await ownRun(runId);
  if (!run) return { ok: false, error: "Nómina no encontrada" };
  const { error, count } = await supabase.from("payroll_runs").delete({ count: "exact" }).eq("id", runId);
  if (error) return fromDb(error);
  if (!count) return { ok: false, error: "Solo se puede eliminar una nómina en borrador" };
  refresh();
  redirect("/nomina");
}

export async function addAdjustment(_prev: State, fd: FormData): Promise<State> {
  const ctx = await requireAdmin();
  const parsed = payrollAdjustmentSchema.safeParse(formToObject(fd));
  if (!parsed.success) return fromZod(parsed.error);
  const a = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.from("payroll_adjustments").insert({
    run_id: a.runId,
    company_id: ctx.company.id,
    employee_id: a.employeeId,
    kind: a.kind,
    description: a.description,
    amount: a.amount,
    affects_tss: a.kind === "income" ? a.affectsTss : false,
    affects_isr: a.kind === "income" ? a.affectsIsr : false,
    created_by: ctx.user.id,
  });
  if (error) return fromDb(error);
  const calc = await calculate(a.runId, ctx.company.id);
  refresh(a.runId);
  return calc?.ok ? { ok: true, message: "Ajuste agregado y nómina recalculada" } : calc;
}

export async function deleteAdjustment(id: string, runId: string): Promise<State> {
  const ctx = await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("payroll_adjustments").delete().eq("id", id).eq("company_id", ctx.company.id);
  if (error) return fromDb(error);
  await calculate(runId, ctx.company.id);
  refresh(runId);
  return { ok: true, message: "Ajuste eliminado y nómina recalculada" };
}

export async function recordPayment(_prev: State, fd: FormData): Promise<State> {
  await requireAdmin();
  const parsed = payrollPaymentSchema.safeParse(formToObject(fd));
  if (!parsed.success) return fromZod(parsed.error);
  const p = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("record_payroll_payment", {
    p_run_id: p.runId,
    // null = todo el lote (la función acepta null aunque el tipo generado diga string)
    p_item_id: p.itemId as unknown as string,
    p_method: p.method,
    p_reference: p.reference ?? "",
    p_paid_at: p.paidAt,
  });
  if (error) return fromDb(error);
  refresh(p.runId);
  return { ok: true, message: data === "paid" ? "Pago registrado. La nómina quedó pagada." : "Pago registrado" };
}

export async function updateRunNote(_prev: State, fd: FormData): Promise<State> {
  const ctx = await requireAdmin();
  const runId = String(fd.get("runId") ?? "");
  const note = String(fd.get("note") ?? "").trim().slice(0, 300) || null;
  const payDate = String(fd.get("payDate") ?? "") || null;
  const supabase = await createClient();
  const { error } = await supabase.from("payroll_runs").update({ note, pay_date: payDate }).eq("id", runId).eq("company_id", ctx.company.id);
  if (error) return fromDb(error);
  refresh(runId);
  return { ok: true, message: "Guardado" };
}

// ─── Préstamos y avances ───────────────────────────────────────────────────
export async function createLoan(_prev: State, fd: FormData): Promise<State> {
  const ctx = await requireAdmin();
  const parsed = loanSchema.safeParse(formToObject(fd));
  if (!parsed.success) return fromZod(parsed.error);
  const l = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.from("loans").insert({
    company_id: ctx.company.id,
    employee_id: l.employeeId,
    kind: l.kind,
    principal: l.principal,
    installments: l.installments,
    // Cuota redondeada hacia arriba al centavo; la última cobra solo el saldo
    installment_amount: Math.ceil((l.principal * 100) / l.installments) / 100,
    balance: l.principal,
    start_date: l.startDate,
    note: l.note,
  });
  if (error) return fromDb(error);
  revalidatePath("/nomina/prestamos");
  return { ok: true, message: l.kind === "advance" ? "Avance registrado: se descuenta completo en la próxima nómina" : "Préstamo registrado" };
}

export async function cancelLoan(id: string): Promise<State> {
  const ctx = await requireAdmin();
  const supabase = await createClient();
  const { error, count } = await supabase.from("loans").update({ status: "cancelled" }, { count: "exact" }).eq("id", id).eq("company_id", ctx.company.id).eq("status", "active");
  if (error) return fromDb(error);
  if (!count) return { ok: false, error: "Solo se cancela un préstamo activo" };
  revalidatePath("/nomina/prestamos");
  return { ok: true, message: "Préstamo cancelado: no se descontarán más cuotas" };
}

// ─── Conceptos ─────────────────────────────────────────────────────────────
export async function saveConcept(_prev: State, fd: FormData): Promise<State> {
  const ctx = await requireAdmin();
  const parsed = payConceptSchema.safeParse(formToObject(fd));
  if (!parsed.success) return fromZod(parsed.error);
  const c = parsed.data;
  const supabase = await createClient();
  const row = {
    company_id: ctx.company.id,
    code: c.code,
    name: c.name,
    kind: c.kind,
    affects_tss: c.kind === "income" ? c.affectsTss : false,
    affects_isr: c.kind === "income" ? c.affectsIsr : false,
  };
  const { error } = c.id ? await supabase.from("pay_concepts").update(row).eq("id", c.id) : await supabase.from("pay_concepts").insert(row);
  if (error) {
    if (error.code === "23505") return { ok: false, error: "Ya existe un concepto con ese código.", fieldErrors: { code: ["Ya existe un concepto con ese código"] } };
    return fromDb(error);
  }
  revalidatePath("/nomina/conceptos");
  return { ok: true, message: c.id ? "Concepto actualizado" : "Concepto creado" };
}

export async function toggleConcept(id: string, active: boolean): Promise<State> {
  const ctx = await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("pay_concepts").update({ active }).eq("id", id).eq("company_id", ctx.company.id);
  if (error) return fromDb(error);
  revalidatePath("/nomina/conceptos");
  return { ok: true, message: active ? "Concepto activado" : "Concepto desactivado" };
}

export async function saveEmployeeConcept(_prev: State, fd: FormData): Promise<State> {
  const ctx = await requireAdmin();
  const parsed = employeeConceptSchema.safeParse(formToObject(fd));
  if (!parsed.success) return fromZod(parsed.error);
  const c = parsed.data;
  const supabase = await createClient();
  const row = {
    company_id: ctx.company.id,
    employee_id: c.employeeId,
    concept_id: c.conceptId,
    amount: c.amount,
    valid_from: c.validFrom,
    valid_to: c.validTo,
    note: c.note,
  };
  const { error } = c.id ? await supabase.from("employee_concepts").update(row).eq("id", c.id) : await supabase.from("employee_concepts").insert(row);
  if (error) return fromDb(error);
  revalidatePath("/nomina/conceptos");
  return { ok: true, message: "Asignación guardada" };
}

export async function deleteEmployeeConcept(id: string): Promise<State> {
  const ctx = await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("employee_concepts").delete().eq("id", id).eq("company_id", ctx.company.id);
  if (error) return fromDb(error);
  revalidatePath("/nomina/conceptos");
  return { ok: true, message: "Asignación eliminada" };
}

// ─── Compartir volante ─────────────────────────────────────────────────────
export async function createPayslipLink(itemId: string): Promise<{ ok: boolean; url?: string; error?: string }> {
  const ctx = await requireAdmin();
  const supabase = await createClient();
  const { data: item } = await supabase
    .from("payroll_items")
    .select("id, run:payroll_runs!inner(status, company_id)")
    .eq("id", itemId)
    .eq("company_id", ctx.company.id)
    .maybeSingle();
  if (!item) return { ok: false, error: "Volante no encontrado" };
  if (item.run.status !== "approved" && item.run.status !== "paid") return { ok: false, error: "Solo se comparten volantes de nóminas aprobadas o pagadas" };
  const { createSlipToken } = await import("@/lib/payroll/slip-link");
  const { headers } = await import("next/headers");
  const h = await headers();
  const origin = process.env.NEXT_PUBLIC_SITE_URL || `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  return { ok: true, url: `${origin}/volante/${createSlipToken(item.id)}` };
}
