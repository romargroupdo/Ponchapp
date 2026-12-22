/** Etiquetas y utilidades de horarios compartidas por el panel. */
export const WEEKDAYS = [
  { value: 1, short: "Lu", label: "Lunes" },
  { value: 2, short: "Ma", label: "Martes" },
  { value: 3, short: "Mi", label: "Miércoles" },
  { value: 4, short: "Ju", label: "Jueves" },
  { value: 5, short: "Vi", label: "Viernes" },
  { value: 6, short: "Sá", label: "Sábado" },
  { value: 0, short: "Do", label: "Domingo" },
] as const;

export const SHIFT_COLOR_CLASS: Record<string, { dot: string; chip: string; label: string }> = {
  yellow: { dot: "bg-brand-yellow", chip: "bg-brand-yellow/15 text-brand-yellow", label: "Amarillo" },
  blue: { dot: "bg-status-excused", chip: "bg-status-excused/15 text-status-excused", label: "Azul" },
  green: { dot: "bg-status-present", chip: "bg-status-present/15 text-status-present", label: "Verde" },
  red: { dot: "bg-status-absent", chip: "bg-status-absent/15 text-status-absent", label: "Rojo" },
  purple: { dot: "bg-brand-label", chip: "bg-brand-label/15 text-brand-label", label: "Morado" },
};

export const LEAVE_TYPE_LABEL: Record<string, string> = {
  vacation: "Vacaciones",
  medical: "Licencia médica",
  permission: "Permiso",
  maternity: "Licencia de maternidad",
  other: "Otro",
};

/** "08:00:00" → "8:00 AM" */
export function formatTime(t: string): string {
  const [h, m] = t.split(":").map(Number);
  const suffix = h < 12 ? "AM" : "PM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

export function formatDays(days: number[]): string {
  const set = new Set(days);
  if (set.size === 7) return "Todos los días";
  if (set.size === 5 && [1, 2, 3, 4, 5].every((d) => set.has(d))) return "Lunes a viernes";
  if (set.size === 6 && [1, 2, 3, 4, 5, 6].every((d) => set.has(d))) return "Lunes a sábado";
  return WEEKDAYS.filter((d) => set.has(d.value)).map((d) => d.short).join(" · ");
}

/** Minutos → "7 h 30 min" / "45 min" / "—" */
export function formatMinutes(min: number | null | undefined, empty = "—"): string {
  if (!min) return empty;
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** Minutos → "7:30" (formato compacto para tablas) */
export function formatHours(min: number | null | undefined): string {
  if (!min) return "—";
  return `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`;
}

/** Duración programada del turno en minutos (descuenta el almuerzo no pagado) */
export function shiftMinutes(s: { start_time: string; end_time: string; lunch_minutes: number; lunch_paid: boolean }): number {
  const toMin = (t: string) => {
    const [h, m] = t.split(":").map(Number);
    return h * 60 + m;
  };
  const span = (toMin(s.end_time) - toMin(s.start_time) + 1440) % 1440 || 1440;
  return span - (s.lunch_paid ? 0 : s.lunch_minutes);
}
