import { allocateWeek } from "./overtime";
import { buildSessions, isIncomplete, MAX_SESSION_MS, type PunchType, type Session } from "./pairing";
import type { LaborRules } from "./rules";
import {
  addDays,
  DAY,
  eachDate,
  fromLocalMs,
  HOUR,
  intersectMs,
  midnight,
  MIN,
  parseTime,
  sumMs,
  toLocalMs,
  toMinutes,
  weekday,
  weekStartOf,
  type Interval,
} from "./time";

export type ShiftDef = {
  id: string;
  /** minutos desde la medianoche */
  startMin: number;
  endMin: number;
  /** 0 = domingo … 6 = sábado */
  days: number[];
  lateToleranceMin: number;
  earlyLeaveToleranceMin: number;
  lunchMinutes: number;
  lunchPaid: boolean;
};
export type ShiftAssignment = { shift: ShiftDef; from: string; to: string | null };
export type LeaveDef = { id: string; start: string; end: string; paid: boolean };
export type HolidayDef = { id: string; date: string; name: string };
export type PunchDef = { at: number; type: PunchType };

export type DayStatus = "present" | "late" | "absent" | "excused" | "holiday" | "rest" | "incomplete";

export type DayResult = {
  date: string;
  shiftId: string | null;
  scheduledMin: number;
  /** ISO UTC */
  firstIn: string | null;
  lastOut: string | null;
  workedMin: number;
  regularMin: number;
  otTier1Min: number;
  otTier2Min: number;
  nightMin: number;
  holidayMin: number;
  restDayMin: number;
  lateMin: number;
  earlyLeaveMin: number;
  lunchMin: number;
  status: DayStatus;
  leaveId: string | null;
  holidayId: string | null;
  issues: string[];
  /** Jornada en curso (hoy, aún sin salida) */
  open: boolean;
};

export type EmployeeInput = {
  hireDate: string;
  punches: PunchDef[];
  assignments: ShiftAssignment[];
  leaves: LeaveDef[];
  holidays: HolidayDef[];
};

export type ComputeOptions = {
  rules: LaborRules;
  /** ¿La empresa poncha el almuerzo? Si no, descontarlo es lo normal y no lleva aviso. Por defecto, sí. */
  punchLunch?: boolean;
  from: string;
  to: string;
  /** ms UTC */
  now: number;
  tz: string;
};

export function shiftOn(assignments: ShiftAssignment[], date: string): ShiftDef | null {
  const a = assignments.find((x) => x.from <= date && (x.to === null || x.to >= date));
  return a?.shift ?? null;
}

/** Ventana del turno en ms locales para una fecha (si termina antes de empezar, cruza la medianoche). */
export function shiftWindow(shift: ShiftDef, date: string): Interval {
  const start = midnight(date) + shift.startMin * MIN;
  let end = midnight(date) + shift.endMin * MIN;
  if (end <= start) end += DAY;
  return [start, end];
}

export function scheduledMinutes(shift: ShiftDef): number {
  const span = (shift.endMin - shift.startMin + 24 * 60) % (24 * 60) || 24 * 60;
  return span - (shift.lunchPaid ? 0 : shift.lunchMinutes);
}

/**
 * ¿A qué día de trabajo pertenece una jornada? Al día en que empieza, salvo que empiece de
 * madrugada dentro de un turno nocturno del día anterior (p. ej. entra tarde a las 00:10 a
 * un turno de 22:00 a 06:00): entonces pertenece al día anterior.
 */
function workDateOf(s: Session, assignments: ShiftAssignment[]): string {
  const d = new Date(s.start).toISOString().slice(0, 10);
  const prev = addDays(d, -1);
  const prevShift = shiftOn(assignments, prev);
  if (prevShift && prevShift.days.includes(weekday(prev))) {
    const [, end] = shiftWindow(prevShift, prev);
    if (end > midnight(d) && s.start < end - HOUR) return prev;
  }
  return d;
}

function nightWindows(rules: LaborRules, date: string): Interval[] {
  const start = parseTime(rules.night_window.start);
  const end = parseTime(rules.night_window.end);
  const out: Interval[] = [];
  for (const d of [addDays(date, -1), date, addDays(date, 1)]) {
    const s = midnight(d) + start * MIN;
    let e = midnight(d) + end * MIN;
    if (e <= s) e += DAY;
    out.push([s, e]);
  }
  return out;
}

const scale = (part: number, worked: number, raw: number) => (raw > 0 ? Math.round((part * worked) / raw) : 0);

/**
 * Calcula la asistencia de un empleado para [from, to]. Internamente amplía el rango a
 * semanas completas para repartir bien las horas extra, pero solo devuelve los días pedidos.
 * Los días futuros y los anteriores a la fecha de ingreso no se devuelven; tampoco los días
 * sin turno, sin ponches, sin permiso ni feriado (no hay nada que mostrar).
 */
export function computeEmployee(input: EmployeeInput, opts: ComputeOptions): DayResult[] {
  const { rules, tz } = opts;
  const nowLocal = toLocalMs(opts.now, tz);
  const today = new Date(nowLocal).toISOString().slice(0, 10);
  const weekFrom = weekStartOf(opts.from, rules.week_start);
  const weekTo = addDays(weekStartOf(opts.to, rules.week_start), 6);

  // Jornadas agrupadas por día de trabajo
  const sessions = buildSessions(input.punches.map((p) => ({ t: toLocalMs(p.at, tz), type: p.type })));
  const byDate = new Map<string, Session[]>();
  for (const s of sessions) {
    const d = workDateOf(s, input.assignments);
    byDate.set(d, [...(byDate.get(d) ?? []), s]);
  }
  const holidays = new Map(input.holidays.map((h) => [h.date, h]));

  const days: (DayResult & { eligible: number })[] = [];
  for (const date of eachDate(weekFrom, weekTo)) {
    if (date > today || date < input.hireDate) continue;
    const shift = shiftOn(input.assignments, date);
    const scheduled = !!shift && shift.days.includes(weekday(date));
    const holiday = holidays.get(date) ?? null;
    const leave = input.leaves.find((l) => l.start <= date && l.end >= date) ?? null;
    const daySessions = byDate.get(date) ?? [];
    const issues = new Set<string>();

    // Tramos trabajados (incluye el tramo abierto de una jornada en curso)
    const segments: Interval[] = [];
    const lunches: Interval[] = [];
    let open = false;
    let incomplete = false;
    for (const s of daySessions) {
      segments.push(...s.segments);
      lunches.push(...s.lunches);
      const stillRunning = s.end === null && nowLocal - s.start < MAX_SESSION_MS && s.issues.length === 0;
      if (stillRunning) {
        open = true;
        if (s.openSince !== null) segments.push([s.openSince, nowLocal]);
      } else if (isIncomplete(s)) {
        incomplete = true;
      }
      s.issues.forEach((i) => issues.add(i));
    }

    const rawMs = sumMs(segments);
    let workedMs = rawMs;
    let lunchMs = sumMs(lunches);

    if (shift && shift.lunchMinutes > 0) {
      if (lunches.length === 0 && !shift.lunchPaid && !open && rawMs >= rules.auto_lunch_after_hours * HOUR) {
        workedMs -= shift.lunchMinutes * MIN;
        lunchMs = shift.lunchMinutes * MIN;
        if (opts.punchLunch !== false) issues.add("Almuerzo descontado: no lo ponchó");
      } else if (lunches.length > 0 && shift.lunchPaid) {
        workedMs += Math.min(lunchMs, shift.lunchMinutes * MIN);
      }
    }

    const worked = toMinutes(Math.max(0, workedMs));
    const holidayDays: Interval[] = [addDays(date, -1), date, addDays(date, 1)]
      .filter((d) => holidays.has(d))
      .map((d) => [midnight(d), midnight(d) + DAY]);
    const nightRaw = toMinutes(intersectMs(segments, nightWindows(rules, date)));
    const holidayRaw = toMinutes(intersectMs(segments, holidayDays));
    const rawMin = toMinutes(rawMs);
    // Si se descontó almuerzo, los minutos nocturnos y de feriado se reducen en proporción
    const nightMin = Math.min(worked, worked === rawMin ? nightRaw : scale(nightRaw, worked, rawMin));
    const holidayMin = Math.min(worked, worked === rawMin ? holidayRaw : scale(holidayRaw, worked, rawMin));
    const restDayMin = shift && !scheduled && worked > 0 ? worked - holidayMin : 0;

    // Tardanza y salida temprana respecto al turno programado
    const starts = segments.map((s) => s[0]);
    const firstIn = daySessions.length ? Math.min(...daySessions.map((s) => s.start)) : null;
    const ends = daySessions.map((s) => s.end).filter((x): x is number => x !== null);
    const lastOut = ends.length ? Math.max(...ends) : null;
    let lateMin = 0;
    let earlyLeaveMin = 0;
    let window: Interval | null = null;
    if (shift && scheduled) {
      window = shiftWindow(shift, date);
      const firstWork = starts.length ? Math.min(...starts) : firstIn;
      if (firstWork !== null && firstWork > window[0] + shift.lateToleranceMin * MIN) {
        lateMin = Math.ceil((firstWork - window[0]) / MIN);
      }
      if (!open && lastOut !== null && !incomplete && lastOut < window[1] - shift.earlyLeaveToleranceMin * MIN) {
        earlyLeaveMin = Math.ceil((window[1] - lastOut) / MIN);
      }
    }

    // Estado del día
    let status: DayStatus | null;
    if (daySessions.length > 0) {
      status = incomplete && !open ? "incomplete" : lateMin > 0 ? "late" : "present";
    } else if (holiday) {
      status = "holiday";
    } else if (leave) {
      status = "excused";
    } else if (shift && scheduled) {
      status = window && nowLocal > window[0] + shift.lateToleranceMin * MIN ? "absent" : null;
    } else if (shift) {
      status = "rest";
    } else {
      status = null;
    }
    if (status === null) continue;
    if (worked > 0 && leave) issues.add("Trabajó durante un permiso");

    days.push({
      date,
      shiftId: shift?.id ?? null,
      scheduledMin: scheduled && shift ? scheduledMinutes(shift) : 0,
      firstIn: firstIn !== null ? new Date(fromLocalMs(firstIn, tz)).toISOString() : null,
      lastOut: lastOut !== null ? new Date(fromLocalMs(lastOut, tz)).toISOString() : null,
      workedMin: worked,
      regularMin: 0,
      otTier1Min: 0,
      otTier2Min: 0,
      nightMin,
      holidayMin,
      restDayMin,
      lateMin,
      earlyLeaveMin,
      lunchMin: toMinutes(lunchMs),
      status,
      leaveId: leave?.id ?? null,
      holidayId: holiday?.id ?? null,
      issues: [...issues],
      open,
      eligible: worked - holidayMin - restDayMin,
    });
  }

  // Pase semanal de horas extra
  const weeks = new Map<string, typeof days>();
  for (const d of days) {
    const w = weekStartOf(d.date, rules.week_start);
    weeks.set(w, [...(weeks.get(w) ?? []), d]);
  }
  for (const list of weeks.values()) {
    const split = allocateWeek(list.map((d) => d.eligible), rules);
    list.forEach((d, i) => {
      d.regularMin = split[i].regular;
      d.otTier1Min = split[i].tier1;
      d.otTier2Min = split[i].tier2;
    });
  }

  return days
    .filter((d) => d.date >= opts.from && d.date <= opts.to)
    .map((d) => {
      const { eligible, ...rest } = d;
      void eligible;
      return rest;
    });
}
