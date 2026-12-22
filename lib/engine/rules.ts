import { z } from "zod";

/**
 * Reglas laborales que usa el motor. Se guardan en `labor_rules` (una fila por clave) y se
 * validan aquí. Los valores por defecto siguen el Código de Trabajo dominicano, pero TODOS
 * quedan marcados como "sin verificar" hasta que el administrador los revise.
 */
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Formato HH:MM");

export const laborRulesSchema = z.object({
  weekly_max_hours: z.number().min(1).max(84),
  daily_max_hours: z.number().min(1).max(24),
  overtime_basis: z.enum(["weekly", "daily_and_weekly"]),
  overtime_tiers: z
    .tuple([
      z.object({ up_to_hours: z.number().min(1).max(168), pct: z.number().min(0).max(300) }),
      z.object({ up_to_hours: z.null(), pct: z.number().min(0).max(300) }),
    ]),
  night_window: z.object({ start: hhmm, end: hhmm }),
  night_surcharge_pct: z.number().min(0).max(300),
  holiday_surcharge_pct: z.number().min(0).max(300),
  rest_day_surcharge_pct: z.number().min(0).max(300),
  auto_lunch_after_hours: z.number().min(0).max(24),
  week_start: z.number().int().min(0).max(6),
  // Nómina
  tss_rates: z.object({ sfs_pct: z.number().min(0).max(20), afp_pct: z.number().min(0).max(20) }),
  tss_caps_monthly: z.object({ sfs: z.number().min(0).max(100_000_000), afp: z.number().min(0).max(100_000_000) }),
  isr_annual_scale: z
    .array(z.object({ up_to: z.number().positive().nullable(), pct: z.number().min(0).max(100) }))
    .min(1)
    .max(10)
    .refine((s) => s[s.length - 1].up_to === null && s.slice(0, -1).every((t) => t.up_to !== null), "El último tramo no tiene tope y los demás sí")
    .refine((s) => s.slice(0, -1).every((t, i) => i === 0 || t.up_to! > s[i - 1].up_to!), "Los topes deben ir de menor a mayor"),
});

export type LaborRules = z.infer<typeof laborRulesSchema>;
export type LaborRuleKey = keyof LaborRules;

export const DEFAULT_RULES: LaborRules = {
  weekly_max_hours: 44,
  daily_max_hours: 8,
  overtime_basis: "weekly",
  overtime_tiers: [
    { up_to_hours: 68, pct: 35 },
    { up_to_hours: null, pct: 100 },
  ],
  night_window: { start: "21:00", end: "07:00" },
  night_surcharge_pct: 15,
  holiday_surcharge_pct: 100,
  rest_day_surcharge_pct: 100,
  auto_lunch_after_hours: 6,
  week_start: 1,
  tss_rates: { sfs_pct: 3.04, afp_pct: 2.87 },
  tss_caps_monthly: { sfs: 220000, afp: 440000 },
  isr_annual_scale: [
    { up_to: 416220, pct: 0 },
    { up_to: 624329, pct: 15 },
    { up_to: 867123, pct: 20 },
    { up_to: null, pct: 25 },
  ],
};

/** Arma las reglas a partir de las filas de `labor_rules`. Una clave inválida usa su valor por defecto. */
export function rulesFromRows(rows: { key: string; value: unknown }[]): { rules: LaborRules; invalid: string[] } {
  const merged: Record<string, unknown> = { ...DEFAULT_RULES };
  const invalid: string[] = [];
  const shape = laborRulesSchema.shape;
  for (const r of rows) {
    if (!(r.key in shape)) continue;
    const parsed = shape[r.key as LaborRuleKey].safeParse(r.value);
    if (parsed.success) merged[r.key] = parsed.data;
    else invalid.push(r.key);
  }
  const rules = laborRulesSchema.parse(merged);
  if (rules.overtime_tiers[0].up_to_hours <= rules.weekly_max_hours) invalid.push("overtime_tiers");
  return { rules, invalid };
}
