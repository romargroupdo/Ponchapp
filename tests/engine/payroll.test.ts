import { describe, expect, it } from "vitest";
import { annualIsr, computePayroll, isPartialPayroll, lastClosedPeriod, minutesAmount, periodCap, periodContaining, periodIsr, type PayrollInput } from "@/lib/engine/payroll";
import { DEFAULT_RULES } from "@/lib/engine/rules";

const H = 60;
const base = (p: Partial<PayrollInput> = {}): PayrollInput => ({
  frequency: "biweekly",
  payType: "hourly",
  hourlyRate: 150,
  minutes: { regular: 0, ot1: 0, ot2: 0, night: 0, restDay: 0, paidLeave: 0 },
  holidays: [],
  productionCents: 0,
  bonusCents: 0,
  incomes: [],
  deductions: [],
  loans: [],
  rules: DEFAULT_RULES,
  ...p,
});
const line = (r: ReturnType<typeof computePayroll>, code: string) => r.lines.find((l) => l.code === code);

describe("ISR", () => {
  const scale = DEFAULT_RULES.isr_annual_scale;
  it("exento hasta el primer tope", () => {
    expect(annualIsr(41_622_000, scale)).toBe(0);
  });
  it("15 % del excedente en el segundo tramo", () => {
    expect(annualIsr(50_000_000, scale)).toBe(Math.round((50_000_000 - 41_622_000) * 0.15));
  });
  it("tercer tramo: RD$31,216.35 + 20 % del excedente", () => {
    expect(annualIsr(70_000_000, scale)).toBe(3_121_635 + Math.round((70_000_000 - 62_432_900) * 0.2));
  });
  it("cuarto tramo: RD$79,775.15 + 25 % del excedente", () => {
    expect(annualIsr(100_000_000, scale)).toBe(7_977_515 + Math.round((100_000_000 - 86_712_300) * 0.25));
  });
  it("salario mensual de RD$50,000 → ISR de RD$1,854.00", () => {
    const tss = Math.round(5_000_000 * 0.0304) + Math.round(5_000_000 * 0.0287);
    expect(periodIsr(5_000_000 - tss, "monthly", scale)).toBe(185_400);
  });
});

describe("Seguridad Social", () => {
  it("el tope mensual se reparte según la frecuencia", () => {
    expect(periodCap(220000, "monthly")).toBe(22_000_000);
    expect(periodCap(220000, "biweekly")).toBe(11_000_000);
    expect(periodCap(220000, "weekly")).toBe(Math.round((22_000_000 * 12) / 52));
  });
  it("SFS y AFP con tope", () => {
    // 300 h a RD$1,000 = RD$300,000 en una quincena: por encima de ambos topes quincenales
    const r = computePayroll(base({ hourlyRate: 1000, minutes: { regular: 300 * H, ot1: 0, ot2: 0, night: 0, restDay: 0, paidLeave: 0 } }));
    expect(r.grossCents).toBe(30_000_000);
    expect(r.sfsCents).toBe(Math.round(11_000_000 * 0.0304));
    expect(r.afpCents).toBe(Math.round(22_000_000 * 0.0287));
  });
  it("conceptos que no cotizan no entran en la base", () => {
    const r = computePayroll(base({ minutes: { regular: 88 * H, ot1: 0, ot2: 0, night: 0, restDay: 0, paidLeave: 0 }, incomes: [{ code: "VIATICO", description: "Viático", amountCents: 500_000, affectsTss: false, affectsIsr: false }] }));
    expect(r.grossCents).toBe(1_320_000 + 500_000);
    expect(r.tssBaseCents).toBe(1_320_000);
  });
});

describe("horas", () => {
  it("normales, extras por tramo, nocturno, feriado, descanso y licencia", () => {
    const r = computePayroll(
      base({
        minutes: { regular: 88 * H, ot1: 4 * H, ot2: 2 * H, night: 10 * H, restDay: 5 * H, paidLeave: 8 * H },
        holidays: [{ minutes: 8 * H, pct: 100 }],
      }),
    );
    expect(line(r, "HORAS")!.amountCents).toBe(1_320_000);
    expect(line(r, "EXTRA1")!.amountCents).toBe(4 * 15_000 * 1.35);
    expect(line(r, "EXTRA2")!.amountCents).toBe(2 * 15_000 * 2);
    expect(line(r, "FERIADO")!.amountCents).toBe(8 * 15_000 * 2);
    expect(line(r, "DESCANSO")!.amountCents).toBe(5 * 15_000 * 2);
    expect(line(r, "NOCTURNO")!.amountCents).toBe(10 * 15_000 * 0.15);
    expect(line(r, "LICENCIA")!.amountCents).toBe(8 * 15_000);
    expect(line(r, "EXTRA1")!.rate).toBe(202.5);
  });
  it("redondea al centavo minuto a minuto", () => {
    expect(minutesAmount(7, 123.45, 1)).toBe(Math.round((7 * 12345) / 60));
  });
  it("el empleado por hora no cobra producción; el de destajo no cobra horas", () => {
    const hourly = computePayroll(base({ minutes: { regular: 8 * H, ot1: 0, ot2: 0, night: 0, restDay: 0, paidLeave: 0 }, productionCents: 99_900 }));
    expect(line(hourly, "PRODUCCION")).toBeUndefined();
    const piece = computePayroll(base({ payType: "piece", minutes: { regular: 8 * H, ot1: 0, ot2: 0, night: 0, restDay: 0, paidLeave: 0 }, productionCents: 99_900 }));
    expect(line(piece, "HORAS")).toBeUndefined();
    expect(piece.grossCents).toBe(99_900);
  });
  it("empleado mixto: horas + producción + bono por meta", () => {
    const r = computePayroll(base({ payType: "mixed", hourlyRate: 120, minutes: { regular: 80 * H, ot1: 0, ot2: 0, night: 0, restDay: 0, paidLeave: 0 }, productionCents: 360_000, bonusCents: 42_850 }));
    expect(r.grossCents).toBe(960_000 + 360_000 + 42_850);
    expect(r.lines.filter((l) => l.kind === "income").map((l) => l.code)).toEqual(["HORAS", "PRODUCCION", "BONO"]);
  });
});

describe("préstamos y descuentos", () => {
  const work = { regular: 88 * H, ot1: 0, ot2: 0, night: 0, restDay: 0, paidLeave: 0 };
  it("avance de RD$3,000: se descuenta completo en la siguiente nómina", () => {
    const r = computePayroll(base({ minutes: work, loans: [{ id: "a", kind: "advance", description: "Avance", installmentCents: 300_000, balanceCents: 300_000 }] }));
    expect(line(r, "AVANCE")).toMatchObject({ amountCents: 300_000, loanId: "a" });
    expect(r.loanCents).toBe(300_000);
    expect(r.netCents).toBe(r.grossCents - r.sfsCents - r.afpCents - r.isrCents - 300_000);
  });
  it("préstamo en 3 cuotas: cobra la cuota, y la última solo el saldo", () => {
    const r1 = computePayroll(base({ minutes: work, loans: [{ id: "p", kind: "loan", description: "Préstamo", installmentCents: 333_334, balanceCents: 1_000_000 }] }));
    expect(r1.loanCents).toBe(333_334);
    const r3 = computePayroll(base({ minutes: work, loans: [{ id: "p", kind: "loan", description: "Préstamo", installmentCents: 333_334, balanceCents: 333_332 }] }));
    expect(r3.loanCents).toBe(333_332);
  });
  it("descuentos mayores que el neto: se limitan, avisan y el neto queda en 0", () => {
    const r = computePayroll(
      base({
        minutes: { ...work, regular: 10 * H },
        loans: [{ id: "p", kind: "loan", description: "Préstamo personal", installmentCents: 1_000_000, balanceCents: 2_000_000 }],
        deductions: [{ code: "COOP", description: "Cooperativa", amountCents: 50_000 }],
      }),
    );
    expect(r.grossCents).toBe(150_000);
    const afterLegal = r.grossCents - r.sfsCents - r.afpCents - r.isrCents;
    expect(r.loanCents).toBe(afterLegal);
    expect(r.netCents).toBe(0);
    expect(line(r, "COOP")).toBeUndefined();
    expect(r.warnings).toHaveLength(2);
    expect(r.warnings[0]).toMatch(/Préstamo personal.*próxima nómina/);
  });
  it("la TSS y el ISR siempre se descuentan primero", () => {
    const r = computePayroll(base({ minutes: work, deductions: [{ code: "X", description: "Uniforme", amountCents: 100 }] }));
    expect(r.lines.filter((l) => l.kind === "deduction").map((l) => l.code)).toEqual(["SFS", "AFP", "X"]);
  });
});

describe("períodos", () => {
  it("quincenas", () => {
    expect(periodContaining("2026-12-10", "biweekly")).toEqual({ start: "2026-12-01", end: "2026-12-15" });
    expect(periodContaining("2026-02-20", "biweekly")).toEqual({ start: "2026-02-16", end: "2026-02-28" });
    expect(lastClosedPeriod("2026-12-21", "biweekly")).toEqual({ start: "2026-12-01", end: "2026-12-15" });
    expect(lastClosedPeriod("2026-12-03", "biweekly")).toEqual({ start: "2026-11-16", end: "2026-11-30" });
  });
  it("una nómina calculada antes del último día está incompleta", () => {
    expect(isPartialPayroll("2026-12-23", "2026-12-31")).toBe(true);
    expect(isPartialPayroll(null, "2026-12-31")).toBe(true);
    expect(isPartialPayroll("2026-12-31", "2026-12-31")).toBe(false);
    expect(isPartialPayroll("2027-01-02", "2026-12-31")).toBe(false);
  });
  it("semanas y meses", () => {
    expect(periodContaining("2026-12-23", "weekly")).toEqual({ start: "2026-12-21", end: "2026-12-27" });
    expect(lastClosedPeriod("2026-12-21", "weekly")).toEqual({ start: "2026-12-14", end: "2026-12-20" });
    expect(lastClosedPeriod("2026-03-05", "monthly")).toEqual({ start: "2026-02-01", end: "2026-02-28" });
  });
});
