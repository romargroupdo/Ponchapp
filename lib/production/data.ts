import "server-only";
import type { AuthContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { computeProduction, type GoalDef } from "@/lib/engine/production";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export async function loadGoals(supabase: Supabase, companyId: string): Promise<GoalDef[]> {
  const { data } = await supabase
    .from("production_goals")
    .select("id, item_id, employee_id, department_id, daily_target_qty, bonus_type, bonus_value, valid_from, valid_to, active")
    .eq("company_id", companyId);
  return (data ?? []).map((g) => ({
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
}

/**
 * Producción de [from, to] con metas y bonos aplicados. RLS limita lo que se ve
 * (el supervisor solo su sucursal, el empleado solo lo suyo).
 */
export async function loadProduction(ctx: AuthContext, from: string, to: string, opts: { branchId?: string; employeeId?: string } = {}) {
  const supabase = await createClient();
  let q = supabase
    .from("production_entries")
    .select("employee_id, item_id, work_date, quantity, amount, employee:employees!inner(first_name, last_name, code, department_id)")
    .eq("company_id", ctx.company.id)
    .gte("work_date", from)
    .lte("work_date", to)
    .limit(20000);
  if (opts.branchId) q = q.eq("branch_id", opts.branchId);
  if (opts.employeeId) q = q.eq("employee_id", opts.employeeId);
  const [{ data: rows }, goals, { data: items }] = await Promise.all([
    q,
    loadGoals(supabase, ctx.company.id),
    supabase.from("production_items").select("id, code, name, unit, rate_per_unit, active").eq("company_id", ctx.company.id).order("name"),
  ]);
  const entries = (rows ?? []).map((r) => ({
    employeeId: r.employee_id,
    itemId: r.item_id,
    date: r.work_date,
    quantity: Number(r.quantity),
    amount: Number(r.amount),
  }));
  const employees = new Map<string, { name: string; code: string; departmentId: string | null }>();
  for (const r of rows ?? []) {
    employees.set(r.employee_id, { name: `${r.employee.first_name} ${r.employee.last_name}`, code: r.employee.code, departmentId: r.employee.department_id });
  }
  const results = computeProduction(entries, goals, new Map([...employees].map(([id, e]) => [id, e.departmentId])));
  return { results, employees, items: items ?? [], goals };
}
