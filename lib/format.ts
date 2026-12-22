import { TZDate } from "@date-fns/tz";
import { format as dfFormat } from "date-fns";
import { es } from "date-fns/locale";

export const APP_TZ = "America/Santo_Domingo";

const money = new Intl.NumberFormat("es-DO", { style: "currency", currency: "DOP", minimumFractionDigits: 2 });

/** RD$1,234.50 */
export function formatMoney(value: number | string | null | undefined): string {
  const n = typeof value === "string" ? Number(value) : (value ?? 0);
  return money.format(Number.isFinite(n) ? n : 0).replace("DOP", "RD$").replace(/\s/g, "");
}

/** 00100000001 → 001-0000000-1 */
export function formatCedula(cedula: string | null | undefined): string {
  const d = (cedula ?? "").replace(/\D/g, "");
  if (d.length !== 11) return cedula ?? "";
  return `${d.slice(0, 3)}-${d.slice(3, 10)}-${d.slice(10)}`;
}

export function normalizeCedula(input: string): string {
  return input.replace(/\D/g, "");
}

/**
 * Valida la cédula dominicana con el dígito verificador (algoritmo de Luhn,
 * pesos 1-2 alternos). Devuelve false si no tiene 11 dígitos.
 */
export function isValidCedula(input: string): boolean {
  const d = normalizeCedula(input);
  if (d.length !== 11) return false;
  let sum = 0;
  for (let i = 0; i < 10; i++) {
    let n = Number(d[i]) * (i % 2 === 0 ? 1 : 2);
    if (n > 9) n -= 9;
    sum += n;
  }
  return (10 - (sum % 10)) % 10 === Number(d[10]);
}

/** Fecha/hora en zona de Santo Domingo con formato de date-fns. */
export function formatInTz(date: Date | string | number, pattern = "d MMM yyyy, h:mm a"): string {
  return dfFormat(new TZDate(new Date(date), APP_TZ), pattern, { locale: es });
}

export function formatDate(date: Date | string | null | undefined): string {
  if (!date) return "—";
  // Fechas "YYYY-MM-DD" (sin hora) se muestran tal cual, sin desplazamiento de zona
  if (typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    const [y, m, d] = date.split("-").map(Number);
    return dfFormat(new Date(y, m - 1, d), "d MMM yyyy", { locale: es });
  }
  return formatInTz(date, "d MMM yyyy");
}

export function initials(first?: string | null, last?: string | null): string {
  return `${(first ?? "").trim().charAt(0)}${(last ?? "").trim().charAt(0)}`.toUpperCase() || "?";
}

/** Hoy (YYYY-MM-DD) en la zona de la empresa. */
export function todayInTz(tz = APP_TZ, now = new Date()): string {
  return dfFormat(new TZDate(now, tz), "yyyy-MM-dd");
}

/** Inicio y fin (ISO UTC) de un día local "YYYY-MM-DD" en la zona dada. */
export function dayRangeUtc(day: string, tz = APP_TZ): { from: string; to: string } {
  const [y, m, d] = day.split("-").map(Number);
  const start = new TZDate(y, m - 1, d, 0, 0, 0, tz);
  const end = new TZDate(y, m - 1, d + 1, 0, 0, 0, tz);
  return { from: new Date(start.getTime()).toISOString(), to: new Date(end.getTime()).toISOString() };
}

/** Valor de <input type="datetime-local"> ("YYYY-MM-DDTHH:mm", hora local de la empresa) → ISO UTC. */
export function localInputToIso(value: string, tz = APP_TZ): string {
  const [date, time] = value.split("T");
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  return new Date(new TZDate(y, m - 1, d, hh, mm, 0, tz).getTime()).toISOString();
}

/** ISO → valor para <input type="datetime-local"> en la zona de la empresa. */
export function isoToLocalInput(iso: string, tz = APP_TZ): string {
  return dfFormat(new TZDate(new Date(iso), tz), "yyyy-MM-dd'T'HH:mm");
}
