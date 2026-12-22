/**
 * Producción: monto por unidades y bono por meta diaria.
 * Los montos se manejan en CENTAVOS enteros para evitar errores de punto flotante.
 */

export type GoalDef = {
  id: string;
  itemId: string;
  employeeId: string | null;
  departmentId: string | null;
  dailyTargetQty: number;
  bonusType: "fixed" | "percent";
  bonusValue: number;
  validFrom: string;
  validTo: string | null;
  active: boolean;
};

export type EntryDef = {
  employeeId: string;
  itemId: string;
  date: string;
  quantity: number;
  /** Monto del registro en pesos (columna generada en la base) */
  amount: number;
};

export type DayItemResult = {
  employeeId: string;
  date: string;
  itemId: string;
  quantity: number;
  amountCents: number;
  goal: GoalDef | null;
  /** cantidad / meta (0 si no hay meta) */
  progress: number;
  met: boolean;
  bonusCents: number;
};

export const toCents = (pesos: number | string) => Math.round(Number(pesos) * 100);
export const fromCents = (cents: number) => cents / 100;

/** Cantidades con 2 decimales sin acumular error flotante */
const addQty = (a: number, b: number) => Math.round((a + b) * 100) / 100;

/**
 * Meta que aplica a un empleado, producto y fecha. La más específica gana:
 * del empleado → de su departamento → general. Si hay varias del mismo nivel, la más reciente.
 */
export function resolveGoal(
  goals: GoalDef[],
  q: { itemId: string; employeeId: string; departmentId: string | null; date: string },
): GoalDef | null {
  const valid = goals.filter(
    (g) => g.active && g.itemId === q.itemId && g.validFrom <= q.date && (g.validTo === null || g.validTo >= q.date),
  );
  const pick = (list: GoalDef[]) => list.sort((a, b) => b.validFrom.localeCompare(a.validFrom))[0] ?? null;
  return (
    pick(valid.filter((g) => g.employeeId === q.employeeId)) ??
    (q.departmentId ? pick(valid.filter((g) => g.departmentId === q.departmentId && !g.employeeId)) : null) ??
    pick(valid.filter((g) => !g.employeeId && !g.departmentId))
  );
}

/** Bono de un día: fijo (RD$ por día que cumple) o porcentaje del monto producido de ese producto ese día. */
export function bonusFor(goal: GoalDef | null, quantity: number, amountCents: number): number {
  if (!goal || quantity < goal.dailyTargetQty) return 0;
  return goal.bonusType === "fixed" ? toCents(goal.bonusValue) : Math.round((amountCents * goal.bonusValue) / 100);
}

/**
 * Agrupa los registros por empleado, día y producto, y aplica la meta de cada combinación.
 * `departments`: departamento de cada empleado (para metas por departamento).
 */
export function computeProduction(entries: EntryDef[], goals: GoalDef[], departments: Map<string, string | null>): DayItemResult[] {
  const groups = new Map<string, { employeeId: string; date: string; itemId: string; quantity: number; amountCents: number }>();
  for (const e of entries) {
    const key = `${e.employeeId}|${e.date}|${e.itemId}`;
    const g = groups.get(key) ?? { employeeId: e.employeeId, date: e.date, itemId: e.itemId, quantity: 0, amountCents: 0 };
    g.quantity = addQty(g.quantity, e.quantity);
    g.amountCents += toCents(e.amount);
    groups.set(key, g);
  }
  return [...groups.values()]
    .map((g) => {
      const goal = resolveGoal(goals, { itemId: g.itemId, employeeId: g.employeeId, departmentId: departments.get(g.employeeId) ?? null, date: g.date });
      const progress = goal ? g.quantity / goal.dailyTargetQty : 0;
      const bonusCents = bonusFor(goal, g.quantity, g.amountCents);
      return { ...g, goal, progress, met: !!goal && g.quantity >= goal.dailyTargetQty, bonusCents };
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.employeeId.localeCompare(b.employeeId));
}

export type EmployeeProductionSummary = {
  employeeId: string;
  amountCents: number;
  bonusCents: number;
  /** Días-producto con meta */
  goalDays: number;
  /** Días-producto en que cumplió la meta */
  metDays: number;
  quantityByItem: Map<string, number>;
};

export function summarizeByEmployee(results: DayItemResult[]): Map<string, EmployeeProductionSummary> {
  const out = new Map<string, EmployeeProductionSummary>();
  for (const r of results) {
    const s = out.get(r.employeeId) ?? { employeeId: r.employeeId, amountCents: 0, bonusCents: 0, goalDays: 0, metDays: 0, quantityByItem: new Map() };
    s.amountCents += r.amountCents;
    s.bonusCents += r.bonusCents;
    if (r.goal) s.goalDays += 1;
    if (r.met) s.metDays += 1;
    s.quantityByItem.set(r.itemId, addQty(s.quantityByItem.get(r.itemId) ?? 0, r.quantity));
    out.set(r.employeeId, s);
  }
  return out;
}
