import "server-only";
import { fetchAll } from "@/lib/attendance/recompute";
import { createAdminClient } from "@/lib/supabase/admin";

export type Settled = { start: string; end: string; status: "approved" | "paid" };

/**
 * Períodos ya aprobados o pagados de cada empleado que tocan [from, to]. Un empleado con su
 * pago registrado cuenta como pagado aunque al resto de la nómina le falte cobrar.
 *
 * Usa la service role (el supervisor no lee nóminas, pero sí ve las horas reiniciadas):
 * QUIEN LLAMA debe haber verificado el acceso a la empresa. No devuelve montos.
 */
export async function getSettledPeriods(companyId: string, from: string, to: string): Promise<Map<string, Settled[]>> {
  const admin = createAdminClient();
  const out = new Map<string, Settled[]>();
  const { data: runs, error } = await admin
    .from("payroll_runs")
    .select("id, status, period_start, period_end")
    .eq("company_id", companyId)
    .in("status", ["approved", "paid"])
    .lte("period_start", to)
    .gte("period_end", from);
  if (error) throw error;
  if (runs.length === 0) return out;
  const runIds = runs.map((r) => r.id);
  const [items, payments] = await Promise.all([
    fetchAll((a, b) => admin.from("payroll_items").select("id, run_id, employee_id").in("run_id", runIds).order("id").range(a, b)),
    fetchAll((a, b) => admin.from("payroll_payments").select("payroll_item_id").in("run_id", runIds).not("payroll_item_id", "is", null).order("id").range(a, b)),
  ]);
  const paidItems = new Set(payments.map((p) => p.payroll_item_id));
  const runById = new Map(runs.map((r) => [r.id, r]));
  for (const it of items) {
    const r = runById.get(it.run_id)!;
    const status = r.status === "paid" || paidItems.has(it.id) ? "paid" : "approved";
    out.set(it.employee_id, [...(out.get(it.employee_id) ?? []), { start: r.period_start, end: r.period_end, status }]);
  }
  return out;
}

export const settledOn = (list: Settled[] | undefined, date: string) => list?.find((s) => s.start <= date && date <= s.end) ?? null;
