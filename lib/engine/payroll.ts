/**
 * Nómina: arma el volante de un empleado a partir de sus horas, su producción, sus
 * conceptos y sus préstamos. Todo en CENTAVOS enteros. Código puro (sin base de datos).
 */
import type { LaborRules } from "./rules";
import { addDays } from "./time";

export type Frequency = "weekly" | "biweekly" | "monthly";
export const PERIODS_PER_YEAR: Record<Frequency, number> = { weekly: 52, biweekly: 24, monthly: 12 };

export type PayLine = {
  kind: "income" | "deduction";
  code: string;
  description: string;
  quantity: number | null;
  rate: number | null;
  amountCents: number;
  loanId?: string;
};

export type PayrollInput = {
  frequency: Frequency;
  payType: "hourly" | "piece" | "mixed";
  hourlyRate: number;
  minutes: { regular: number; ot1: number; ot2: number; night: number; restDay: number; paidLeave: number };
  /** Minutos en feriado agrupados por recargo (cada feriado puede tener el suyo) */
  holidays: { minutes: number; pct: number }[];
  productionCents: number;
  bonusCents: number;
  /** Ingresos adicionales (conceptos recurrentes y ajustes) */
  incomes: { code: string; description: string; amountCents: number; affectsTss: boolean; affectsIsr: boolean }[];
  /** Descuentos que no son préstamos (cooperativa, uniformes, ajustes…) */
  deductions: { code: string; description: string; amountCents: number }[];
  /** Préstamos y avances activos, en el orden en que se cobran */
  loans: { id: string; kind: "loan" | "advance"; description: string; installmentCents: number; balanceCents: number }[];
  rules: LaborRules;
};

export type PayrollResult = {
  lines: PayLine[];
  grossCents: number;
  tssBaseCents: number;
  isrBaseCents: number;
  sfsCents: number;
  afpCents: number;
  isrCents: number;
  loanCents: number;
  otherDeductionCents: number;
  totalDeductionCents: number;
  netCents: number;
  warnings: string[];
};

const hours = (min: number) => Math.round((min / 60) * 100) / 100;
const pct = (n: number) => n.toLocaleString("es-DO", { maximumFractionDigits: 2 });
const money = (cents: number) => `RD$${(cents / 100).toLocaleString("es-DO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Monto de unos minutos a la tarifa por hora con un factor (1 = normal, 1.35 = extra al 35 %…) */
export function minutesAmount(minutes: number, hourlyRate: number, factor: number): number {
  return Math.round((minutes * Math.round(hourlyRate * 100) * factor) / 60);
}

/** ISR anual por tramos: cada tramo paga su % sobre la parte del ingreso que cae en él. */
export function annualIsr(annualCents: number, scale: LaborRules["isr_annual_scale"]): number {
  let tax = 0;
  let floor = 0;
  for (const t of scale) {
    const top = t.up_to === null ? Infinity : Math.round(t.up_to * 100);
    if (annualCents > floor) tax += ((Math.min(annualCents, top) - floor) * t.pct) / 100;
    floor = top;
    if (annualCents <= top) break;
  }
  return Math.round(tax);
}

/** ISR del período: se anualiza la base (ya sin TSS), se aplica la escala y se divide entre los períodos del año. */
export function periodIsr(baseCents: number, frequency: Frequency, scale: LaborRules["isr_annual_scale"]): number {
  if (baseCents <= 0) return 0;
  const n = PERIODS_PER_YEAR[frequency];
  return Math.round(annualIsr(baseCents * n, scale) / n);
}

/** Tope del salario cotizable para el período (el tope de la TSS es mensual). */
export function periodCap(monthlyCap: number, frequency: Frequency): number {
  return Math.round((monthlyCap * 100 * 12) / PERIODS_PER_YEAR[frequency]);
}

export function computePayroll(input: PayrollInput): PayrollResult {
  const { rules, minutes: m, hourlyRate: rate } = input;
  const lines: PayLine[] = [];
  const warnings: string[] = [];
  let tssBase = 0;
  let isrBase = 0;
  const income = (code: string, description: string, amountCents: number, quantity: number | null, lineRate: number | null, affectsTss = true, affectsIsr = true) => {
    if (amountCents <= 0) return;
    lines.push({ kind: "income", code, description, quantity, rate: lineRate, amountCents });
    if (affectsTss) tssBase += amountCents;
    if (affectsIsr) isrBase += amountCents;
  };

  // Horas
  if (input.payType !== "piece") {
    const [t1, t2] = rules.overtime_tiers;
    const r = (factor: number) => Math.round(rate * factor * 100) / 100;
    income("HORAS", "Horas normales", minutesAmount(m.regular, rate, 1), hours(m.regular), rate);
    income("EXTRA1", `Horas extra (${pct(t1.pct)} %)`, minutesAmount(m.ot1, rate, 1 + t1.pct / 100), hours(m.ot1), r(1 + t1.pct / 100));
    income("EXTRA2", `Horas extra (${pct(t2.pct)} %)`, minutesAmount(m.ot2, rate, 1 + t2.pct / 100), hours(m.ot2), r(1 + t2.pct / 100));
    for (const h of input.holidays) {
      income("FERIADO", `Horas en feriado (+${pct(h.pct)} %)`, minutesAmount(h.minutes, rate, 1 + h.pct / 100), hours(h.minutes), r(1 + h.pct / 100));
    }
    const rest = rules.rest_day_surcharge_pct;
    income("DESCANSO", `Horas en día de descanso (+${pct(rest)} %)`, minutesAmount(m.restDay, rate, 1 + rest / 100), hours(m.restDay), r(1 + rest / 100));
    const night = rules.night_surcharge_pct;
    income("NOCTURNO", `Recargo nocturno (${pct(night)} %)`, minutesAmount(m.night, rate, night / 100), hours(m.night), r(night / 100));
    income("LICENCIA", "Licencia pagada", minutesAmount(m.paidLeave, rate, 1), hours(m.paidLeave), rate);
  }

  // Producción
  if (input.payType !== "hourly") {
    income("PRODUCCION", "Producción", input.productionCents, null, null);
    income("BONO", "Bono por metas de producción", input.bonusCents, null, null);
  }

  for (const i of input.incomes) income(i.code, i.description, i.amountCents, null, null, i.affectsTss, i.affectsIsr);

  const gross = lines.reduce((a, l) => a + l.amountCents, 0);

  // Seguridad Social (con tope) e ISR
  const sfs = Math.round((Math.min(tssBase, periodCap(rules.tss_caps_monthly.sfs, input.frequency)) * rules.tss_rates.sfs_pct) / 100);
  const afp = Math.round((Math.min(tssBase, periodCap(rules.tss_caps_monthly.afp, input.frequency)) * rules.tss_rates.afp_pct) / 100);
  const isrTaxable = Math.max(0, isrBase - sfs - afp);
  const isr = periodIsr(isrTaxable, input.frequency, rules.isr_annual_scale);
  const legal: PayLine[] = [
    { kind: "deduction", code: "SFS", description: `Seguro Familiar de Salud (${pct(rules.tss_rates.sfs_pct)} %)`, quantity: null, rate: null, amountCents: sfs },
    { kind: "deduction", code: "AFP", description: `Fondo de pensiones (${pct(rules.tss_rates.afp_pct)} %)`, quantity: null, rate: null, amountCents: afp },
    { kind: "deduction", code: "ISR", description: "Impuesto sobre la Renta", quantity: null, rate: null, amountCents: isr },
  ].filter((l) => l.amountCents > 0) as PayLine[];
  lines.push(...legal);
  let available = gross - sfs - afp - isr;

  // Préstamos y avances: hasta donde alcance el neto; el saldo sigue para la próxima nómina
  let loanCents = 0;
  for (const loan of input.loans) {
    const due = Math.min(loan.installmentCents, loan.balanceCents);
    if (due <= 0) continue;
    const take = Math.max(0, Math.min(due, available));
    if (take < due) {
      warnings.push(`${loan.description}: se descontó ${money(take)} de ${money(due)} porque no alcanzó el neto; el resto queda para la próxima nómina`);
    }
    if (take > 0) {
      lines.push({ kind: "deduction", code: loan.kind === "advance" ? "AVANCE" : "PRESTAMO", description: loan.description, quantity: null, rate: null, amountCents: take, loanId: loan.id });
      loanCents += take;
      available -= take;
    }
  }

  // Otros descuentos
  let otherCents = 0;
  for (const d of input.deductions) {
    if (d.amountCents <= 0) continue;
    const take = Math.max(0, Math.min(d.amountCents, available));
    if (take < d.amountCents) warnings.push(`${d.description}: se descontó ${money(take)} de ${money(d.amountCents)} porque no alcanzó el neto`);
    if (take > 0) {
      lines.push({ kind: "deduction", code: d.code, description: d.description, quantity: null, rate: null, amountCents: take });
      otherCents += take;
      available -= take;
    }
  }

  const totalDeduction = sfs + afp + isr + loanCents + otherCents;
  return {
    lines,
    grossCents: gross,
    tssBaseCents: tssBase,
    isrBaseCents: isrTaxable,
    sfsCents: sfs,
    afpCents: afp,
    isrCents: isr,
    loanCents,
    otherDeductionCents: otherCents,
    totalDeductionCents: totalDeduction,
    netCents: gross - totalDeduction,
    warnings,
  };
}

// ─── Períodos ──────────────────────────────────────────────────────────────
const lastDayOfMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

/** Período que contiene la fecha: semana (según week_start), quincena (1–15 / 16–fin) o mes. */
export function periodContaining(date: string, frequency: Frequency, weekStart = 1): { start: string; end: string } {
  const [y, m, d] = date.split("-").map(Number);
  if (frequency === "monthly") return { start: iso(y, m, 1), end: iso(y, m, lastDayOfMonth(y, m)) };
  if (frequency === "biweekly") return d <= 15 ? { start: iso(y, m, 1), end: iso(y, m, 15) } : { start: iso(y, m, 16), end: iso(y, m, lastDayOfMonth(y, m)) };
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const start = addDays(date, -((dow - weekStart + 7) % 7));
  return { start, end: addDays(start, 6) };
}

/**
 * La nómina se calculó antes de llegar al último día del período: le faltan días y no se puede
 * aprobar hasta recalcularla. `calculatedOn` es la fecha local del último cálculo.
 */
export function isPartialPayroll(calculatedOn: string | null, periodEnd: string): boolean {
  return calculatedOn === null || calculatedOn < periodEnd;
}

/** Último período ya terminado antes de `today` (el que normalmente se paga). */
export function lastClosedPeriod(today: string, frequency: Frequency, weekStart = 1) {
  const current = periodContaining(today, frequency, weekStart);
  return periodContaining(addDays(current.start, -1), frequency, weekStart);
}
