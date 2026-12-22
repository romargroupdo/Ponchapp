import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

export type SlipLine = { kind: "income" | "deduction"; description: string; quantity: number | null; rate: number | null; amount: number };
export type Slip = {
  itemId: string;
  employee: { name: string; code: string; cedula: string; position: string | null; branch: string | null; bank: string | null; account_last4: string | null };
  payType: "hourly" | "piece" | "mixed";
  hours: { regular: number; ot1: number; ot2: number; night: number; holiday: number; restDay: number; paidLeave: number };
  gross: number;
  totalDeductions: number;
  net: number;
  lines: SlipLine[];
};
export type SlipBatch = {
  company: { name: string; rnc: string | null };
  run: { id: string; periodStart: string; periodEnd: string; payDate: string | null; status: string; frequency: string };
  slips: Slip[];
};

/**
 * Datos de los volantes de una nómina. Con el cliente del usuario, RLS decide qué ve
 * (el admin todo; el empleado solo lo suyo de nóminas aprobadas o pagadas).
 */
export async function loadSlips(db: SupabaseClient<Database>, runId: string, opts: { employeeId?: string; itemId?: string } = {}): Promise<SlipBatch | null> {
  const { data: run } = await db.from("payroll_runs").select("id, company_id, period_start, period_end, pay_date, status, frequency").eq("id", runId).maybeSingle();
  if (!run) return null;
  let q = db.from("payroll_items").select("*").eq("run_id", runId);
  if (opts.employeeId) q = q.eq("employee_id", opts.employeeId);
  if (opts.itemId) q = q.eq("id", opts.itemId);
  const [{ data: company }, { data: items }] = await Promise.all([db.from("companies").select("name, rnc").eq("id", run.company_id).maybeSingle(), q]);
  if (!items?.length) return null;
  const { data: lines } = await db
    .from("payroll_item_lines")
    .select("item_id, kind, description, quantity, rate, amount, sort")
    .in(
      "item_id",
      items.map((i) => i.id),
    )
    .order("sort");
  const slips = items
    .map((i) => ({
      itemId: i.id,
      employee: i.employee_snapshot as Slip["employee"],
      payType: i.pay_type,
      hours: {
        regular: i.regular_min / 60,
        ot1: i.ot1_min / 60,
        ot2: i.ot2_min / 60,
        night: i.night_min / 60,
        holiday: i.holiday_min / 60,
        restDay: i.rest_day_min / 60,
        paidLeave: i.paid_leave_min / 60,
      },
      gross: Number(i.gross),
      totalDeductions: Number(i.total_deductions),
      net: Number(i.net),
      lines: (lines ?? [])
        .filter((l) => l.item_id === i.id)
        .map((l) => ({ kind: l.kind, description: l.description, quantity: l.quantity === null ? null : Number(l.quantity), rate: l.rate === null ? null : Number(l.rate), amount: Number(l.amount) })),
    }))
    .sort((a, b) => a.employee.name.localeCompare(b.employee.name, "es"));
  return {
    company: { name: company?.name ?? "", rnc: company?.rnc ?? null },
    run: { id: run.id, periodStart: run.period_start, periodEnd: run.period_end, payDate: run.pay_date, status: run.status, frequency: run.frequency },
    slips,
  };
}
