import "server-only";
import { ensureAttendance } from "@/lib/attendance/fresh";
import { fetchAll } from "@/lib/attendance/recompute";
import type { AuthContext } from "@/lib/auth/session";
import { periodContaining, type Frequency } from "@/lib/engine/payroll";
import { todayInTz } from "@/lib/format";
import { getSettledPeriods, settledOn } from "@/lib/payroll/settled";
import { createClient } from "@/lib/supabase/server";

const PERIOD_LABEL: Record<Frequency, string> = { weekly: "la semana en curso", biweekly: "la quincena en curso", monthly: "el mes en curso" };

/** Minutos trabajados y de almuerzo de cada empleado desde el inicio del período de pago hasta hoy, sin los días ya pagados. */
export async function getPeriodHours(ctx: AuthContext, employeeIds: string[]) {
  const supabase = await createClient();
  const { data: company } = await supabase.from("companies").select("pay_frequency, punch_lunch").eq("id", ctx.company.id).single();
  const frequency: Frequency = company?.pay_frequency ?? "biweekly";
  const to = todayInTz();
  const from = periodContaining(to, frequency).start;

  const byEmployee = new Map<string, { worked: number; lunch: number }>();
  if (employeeIds.length > 0) {
    await ensureAttendance(ctx, from, to);
    const [settled, days] = await Promise.all([
      getSettledPeriods(ctx.company.id, from, to),
      fetchAll((a, b) =>
        supabase
          .from("attendance_days")
          .select("employee_id, work_date, worked_min, lunch_min")
          .eq("company_id", ctx.company.id)
          .gte("work_date", from)
          .lte("work_date", to)
          .order("id")
          .range(a, b),
      ),
    ]);
    const wanted = new Set(employeeIds);
    for (const d of days) {
      if (!wanted.has(d.employee_id) || settledOn(settled.get(d.employee_id), d.work_date)?.status === "paid") continue;
      const t = byEmployee.get(d.employee_id) ?? { worked: 0, lunch: 0 };
      byEmployee.set(d.employee_id, { worked: t.worked + d.worked_min, lunch: t.lunch + d.lunch_min });
    }
  }
  // Sin ponche de almuerzo, la columna solo aparece si algún turno lo descontó
  const showLunch = (company?.punch_lunch ?? true) || [...byEmployee.values()].some((t) => t.lunch > 0);
  return { from, to, periodLabel: PERIOD_LABEL[frequency], showLunch, byEmployee };
}
