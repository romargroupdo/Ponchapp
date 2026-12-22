import { describe, expect, it } from "vitest";
import { bonusFor, computeProduction, resolveGoal, summarizeByEmployee, toCents, type GoalDef } from "@/lib/engine/production";

const goal = (p: Partial<GoalDef>): GoalDef => ({
  id: "g",
  itemId: "caja",
  employeeId: null,
  departmentId: null,
  dailyTargetQty: 100,
  bonusType: "fixed",
  bonusValue: 200,
  validFrom: "2026-01-01",
  validTo: null,
  active: true,
  ...p,
});

describe("metas", () => {
  const general = goal({ id: "general" });
  const dept = goal({ id: "depto", departmentId: "empaque", dailyTargetQty: 120 });
  const personal = goal({ id: "personal", employeeId: "ana", dailyTargetQty: 80 });
  const goals = [general, dept, personal];

  it("la meta del empleado gana sobre la del departamento y la general", () => {
    expect(resolveGoal(goals, { itemId: "caja", employeeId: "ana", departmentId: "empaque", date: "2026-03-02" })?.id).toBe("personal");
    expect(resolveGoal(goals, { itemId: "caja", employeeId: "luis", departmentId: "empaque", date: "2026-03-02" })?.id).toBe("depto");
    expect(resolveGoal(goals, { itemId: "caja", employeeId: "jose", departmentId: "almacen", date: "2026-03-02" })?.id).toBe("general");
  });

  it("respeta la vigencia, el estado y el producto", () => {
    const g = [goal({ id: "vieja", validTo: "2026-02-28" }), goal({ id: "inactiva", active: false }), goal({ id: "otra", itemId: "saco" })];
    expect(resolveGoal(g, { itemId: "caja", employeeId: "x", departmentId: null, date: "2026-03-01" })).toBeNull();
    expect(resolveGoal(g, { itemId: "caja", employeeId: "x", departmentId: null, date: "2026-02-15" })?.id).toBe("vieja");
  });

  it("si hay dos del mismo nivel, gana la más reciente", () => {
    const g = [goal({ id: "enero" }), goal({ id: "marzo", validFrom: "2026-03-01", dailyTargetQty: 150 })];
    expect(resolveGoal(g, { itemId: "caja", employeeId: "x", departmentId: null, date: "2026-03-10" })?.id).toBe("marzo");
  });
});

describe("bonos", () => {
  it("bono fijo solo si alcanza la meta", () => {
    expect(bonusFor(goal({}), 99.99, 50000)).toBe(0);
    expect(bonusFor(goal({}), 100, 50000)).toBe(20000);
  });
  it("bono porcentual sobre el monto del día", () => {
    expect(bonusFor(goal({ bonusType: "percent", bonusValue: 10 }), 150, toCents(750.55))).toBe(7506);
  });
  it("sin meta no hay bono", () => {
    expect(bonusFor(null, 1000, 100000)).toBe(0);
  });
});

describe("cálculo por día", () => {
  it("suma varios registros del mismo día antes de comparar con la meta", () => {
    const entries = [
      { employeeId: "ana", itemId: "caja", date: "2026-03-02", quantity: 60, amount: 300 },
      { employeeId: "ana", itemId: "caja", date: "2026-03-02", quantity: 45.5, amount: 227.5 },
      { employeeId: "ana", itemId: "caja", date: "2026-03-03", quantity: 70, amount: 350 },
    ];
    const res = computeProduction(entries, [goal({})], new Map([["ana", null]]));
    expect(res).toHaveLength(2);
    expect(res[0]).toMatchObject({ date: "2026-03-02", quantity: 105.5, amountCents: 52750, met: true, bonusCents: 20000 });
    expect(res[1]).toMatchObject({ date: "2026-03-03", met: false, bonusCents: 0 });
    expect(res[1].progress).toBeCloseTo(0.7);

    const sum = summarizeByEmployee(res).get("ana")!;
    expect(sum.amountCents).toBe(87750);
    expect(sum.bonusCents).toBe(20000);
    expect(sum).toMatchObject({ goalDays: 2, metDays: 1 });
    expect(sum.quantityByItem.get("caja")).toBe(175.5);
  });

  it("no acumula error de punto flotante en montos", () => {
    const entries = Array.from({ length: 10 }, () => ({ employeeId: "a", itemId: "caja", date: "2026-03-02", quantity: 0.1, amount: 0.1 }));
    const [r] = computeProduction(entries, [], new Map());
    expect(r.quantity).toBe(1);
    expect(r.amountCents).toBe(100);
  });
});
