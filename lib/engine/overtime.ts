import type { LaborRules } from "./rules";

export type OvertimeSplit = { regular: number; tier1: number; tier2: number };

/**
 * Reparte las horas de una semana (en minutos, en orden cronológico) entre normales y los
 * dos tramos de horas extra.
 *
 *  - Base semanal: lo que pase de `weekly_max_hours` (44 h) es extra.
 *  - Base diaria y semanal: además, lo que pase de `daily_max_hours` (8 h) en un día es extra
 *    aunque la semana no llegue a 44 h.
 *  - Tramo 1 (35 %) mientras el total de la semana no pase de `overtime_tiers[0].up_to_hours`
 *    (68 h); el resto es tramo 2 (100 %).
 *
 * `eligible` excluye los minutos en feriado o día de descanso, que se pagan con su propio recargo.
 */
export function allocateWeek(eligible: number[], rules: LaborRules): OvertimeSplit[] {
  const weeklyCap = rules.weekly_max_hours * 60;
  const dailyCap = rules.daily_max_hours * 60;
  const tier1Cap = rules.overtime_tiers[0].up_to_hours * 60;
  let regularSoFar = 0;
  let totalSoFar = 0;

  return eligible.map((minutes) => {
    const m = Math.max(0, Math.floor(minutes));
    const dailyExcess = rules.overtime_basis === "daily_and_weekly" ? Math.max(0, m - dailyCap) : 0;
    const candidate = m - dailyExcess;
    const regular = Math.min(candidate, Math.max(0, weeklyCap - regularSoFar));
    const overtime = m - regular;
    regularSoFar += regular;
    totalSoFar += regular;
    const tier1 = Math.min(overtime, Math.max(0, tier1Cap - totalSoFar));
    const tier2 = overtime - tier1;
    totalSoFar += overtime;
    return { regular, tier1, tier2 };
  });
}
