"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { recomputeAttendance } from "@/lib/attendance/recompute";
import { laborRulesSchema, type LaborRuleKey } from "@/lib/engine/rules";
import { addDays } from "@/lib/engine/time";
import { fromDb, type ActionState } from "@/lib/actions";
import { todayInTz } from "@/lib/format";

type State = ActionState<unknown>;

const num = (fd: FormData, k: string) => {
  const v = String(fd.get(k) ?? "").trim();
  return v === "" ? NaN : Number(v);
};

// jsonb reordena las claves al guardar: se comparan con las claves ordenadas
function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object") {
    return `{${Object.keys(v as Record<string, unknown>)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v);
}

export async function saveLaborRules(_prev: State, fd: FormData): Promise<State> {
  const ctx = await requireAdmin();
  const candidate = {
    weekly_max_hours: num(fd, "weekly_max_hours"),
    daily_max_hours: num(fd, "daily_max_hours"),
    overtime_basis: String(fd.get("overtime_basis")),
    overtime_tiers: [
      { up_to_hours: num(fd, "tier1_up_to"), pct: num(fd, "tier1_pct") },
      { up_to_hours: null, pct: num(fd, "tier2_pct") },
    ],
    night_window: { start: String(fd.get("night_start")), end: String(fd.get("night_end")) },
    night_surcharge_pct: num(fd, "night_surcharge_pct"),
    holiday_surcharge_pct: num(fd, "holiday_surcharge_pct"),
    rest_day_surcharge_pct: num(fd, "rest_day_surcharge_pct"),
    auto_lunch_after_hours: num(fd, "auto_lunch_after_hours"),
    week_start: num(fd, "week_start"),
    tss_rates: { sfs_pct: num(fd, "sfs_pct"), afp_pct: num(fd, "afp_pct") },
    tss_caps_monthly: { sfs: num(fd, "cap_sfs"), afp: num(fd, "cap_afp") },
    // Tantos tramos como envíe el formulario; el último no tiene tope
    isr_annual_scale: Array.from({ length: 10 }, (_, i) => i)
      .filter((i) => fd.has(`isr_pct_${i}`))
      .map((i, idx, all) => ({ up_to: idx === all.length - 1 ? null : num(fd, `isr_up_to_${i}`), pct: num(fd, `isr_pct_${i}`) })),
  };
  const parsed = laborRulesSchema.safeParse(candidate);
  if (!parsed.success) {
    const fieldErrors: Record<string, string[]> = {};
    for (const i of parsed.error.issues) {
      const path = i.path.join(".");
      const key =
        path === "overtime_tiers.0.up_to_hours" ? "tier1_up_to"
        : path === "overtime_tiers.0.pct" ? "tier1_pct"
        : path === "overtime_tiers.1.pct" ? "tier2_pct"
        : path === "night_window.start" ? "night_start"
        : path === "night_window.end" ? "night_end"
        : path.startsWith("tss_rates.") ? path.slice("tss_rates.".length)
        : path === "tss_caps_monthly.sfs" ? "cap_sfs"
        : path === "tss_caps_monthly.afp" ? "cap_afp"
        : path.startsWith("isr_annual_scale") ? "isr_scale"
        : String(i.path[0]);
      (fieldErrors[key] ??= []).push(i.message);
    }
    return { ok: false, error: "Revisa los campos marcados.", fieldErrors };
  }
  const rules = parsed.data;
  if (rules.overtime_tiers[0].up_to_hours <= rules.weekly_max_hours) {
    return { ok: false, error: "Revisa los campos marcados.", fieldErrors: { tier1_up_to: ["Debe ser mayor que la jornada semanal"] } };
  }

  const supabase = await createClient();
  const { data: current } = await supabase.from("labor_rules").select("key, value, verified").eq("company_id", ctx.company.id);
  const byKey = new Map((current ?? []).map((r) => [r.key, r]));
  // Solo se escriben las reglas que cambiaron, para que la auditoría muestre cambios reales
  const changed = (Object.keys(rules) as LaborRuleKey[]).filter((key) => {
    const before = byKey.get(key);
    const verified = fd.get(`verified_${key}`) === "on";
    return !before || canonical(before.value) !== canonical(rules[key]) || before.verified !== verified;
  });
  if (changed.length === 0) return { ok: true, message: "No hubo cambios" };
  // Las reglas de nómina no cambian la asistencia: solo esas no obligan a recalcular
  const PAYROLL_KEYS: LaborRuleKey[] = ["tss_rates", "tss_caps_monthly", "isr_annual_scale"];
  const valuesChanged = changed.some((key) => !PAYROLL_KEYS.includes(key) && canonical(byKey.get(key)?.value) !== canonical(rules[key]));
  for (const key of changed) {
    const { error } = await supabase
      .from("labor_rules")
      .update({ value: rules[key], verified: fd.get(`verified_${key}`) === "on", updated_by: ctx.user.id })
      .eq("company_id", ctx.company.id)
      .eq("key", key);
    if (error) return fromDb(error);
  }
  if (!valuesChanged) {
    revalidatePath("/configuracion/reglas");
    return { ok: true, message: "Reglas guardadas" };
  }

  const today = todayInTz();
  try {
    await recomputeAttendance({ companyId: ctx.company.id, from: addDays(today, -14), to: today });
  } catch (e) {
    console.error(e);
  }
  revalidatePath("/configuracion/reglas");
  revalidatePath("/horarios", "layout");
  return { ok: true, message: "Reglas guardadas. Se recalcularon las últimas 2 semanas." };
}
