import { TZDate } from "@date-fns/tz";

/**
 * Utilidades de tiempo del motor. El motor trabaja en "milisegundos locales": la hora de
 * pared de la empresa tratada como si fuera UTC. Así las fechas y los días de la semana
 * se calculan con getUTC*() sin depender de la zona del servidor.
 */
export const MIN = 60_000;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;

export type Interval = [number, number];

function offsetMs(utcMs: number, tz: string): number {
  return -new TZDate(utcMs, tz).getTimezoneOffset() * MIN;
}

export function toLocalMs(utcMs: number, tz: string): number {
  return utcMs + offsetMs(utcMs, tz);
}

export function fromLocalMs(localMs: number, tz: string): number {
  let utc = localMs - offsetMs(localMs, tz);
  utc = localMs - offsetMs(utc, tz);
  return utc;
}

/** "YYYY-MM-DD" → ms locales de la medianoche */
export function midnight(date: string): number {
  return Date.parse(`${date}T00:00:00Z`);
}

export function dateOf(localMs: number): string {
  return new Date(localMs).toISOString().slice(0, 10);
}

export function addDays(date: string, n: number): string {
  return dateOf(midnight(date) + n * DAY);
}

/** 0 = domingo … 6 = sábado */
export function weekday(date: string): number {
  return new Date(midnight(date)).getUTCDay();
}

/** Inicio de la semana que contiene `date` (weekStart: 0 = domingo, 1 = lunes). */
export function weekStartOf(date: string, weekStart: number): string {
  const diff = (weekday(date) - weekStart + 7) % 7;
  return addDays(date, -diff);
}

/** Fechas desde `from` hasta `to`, ambas incluidas. */
export function eachDate(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

/** "HH:MM" o "HH:MM:SS" → minutos desde la medianoche */
export function parseTime(t: string): number {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

export function overlapMs(a: Interval, b: Interval): number {
  return Math.max(0, Math.min(a[1], b[1]) - Math.max(a[0], b[0]));
}

/** Suma de la intersección entre dos listas de intervalos */
export function intersectMs(xs: Interval[], ys: Interval[]): number {
  let total = 0;
  for (const x of xs) for (const y of ys) total += overlapMs(x, y);
  return total;
}

export function sumMs(xs: Interval[]): number {
  return xs.reduce((acc, [s, e]) => acc + Math.max(0, e - s), 0);
}

export const toMinutes = (ms: number) => Math.floor(ms / MIN);
