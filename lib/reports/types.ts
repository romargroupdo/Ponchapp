/** Tipos y utilidades puras de los reportes (se usan en servidor, pruebas y vista previa). */

export const REPORT_KINDS = ["asistencia", "ponches", "produccion", "nomina"] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];

export const REPORT_INFO: Record<ReportKind, { label: string; description: string; adminOnly: boolean; maxDays: number }> = {
  asistencia: {
    label: "Asistencia por empleado",
    description: "Días trabajados, tardanzas, ausencias y horas (normales, extra, nocturnas, feriado) de cada empleado.",
    adminOnly: false,
    maxDays: 93,
  },
  ponches: {
    label: "Detalle de ponches",
    description: "Cada ponche del período con hora, tipo, forma de ponchar y si quedó para revisión.",
    adminOnly: false,
    maxDays: 93,
  },
  produccion: {
    label: "Producción por empleado",
    description: "Unidades producidas por empleado y producto, metas cumplidas y, para el administrador, montos y bonos.",
    adminOnly: false,
    maxDays: 93,
  },
  nomina: {
    label: "Costo de nómina",
    description: "Bruto, descuentos de ley, préstamos y neto por empleado de las nóminas aprobadas o pagadas del período.",
    adminOnly: true,
    maxDays: 366,
  },
};

/** text: texto libre · int: entero · hours: minutos que se muestran como horas · money: pesos · decimal: cantidad con decimales */
export type ColumnKind = "text" | "int" | "hours" | "money" | "decimal";
export type ReportColumn = { key: string; label: string; kind: ColumnKind; /** sumar en la fila de totales */ total?: boolean };
export type ReportCell = string | number | null;
export type ReportRow = Record<string, ReportCell>;

export type Report = {
  kind: ReportKind;
  title: string;
  /** Empresa, período y filtros, para el encabezado del Excel y del PDF */
  subtitle: string;
  columns: ReportColumn[];
  rows: ReportRow[];
  totals: ReportRow | null;
  /** Se recortó por el límite de filas */
  truncated: boolean;
  generatedAt: string;
};

export const REPORT_MAX_ROWS = 5000;

/** Suma las columnas marcadas con `total`, sin errores de punto flotante en pesos. */
export function computeTotals(columns: ReportColumn[], rows: ReportRow[]): ReportRow | null {
  const totalCols = columns.filter((c) => c.total);
  if (totalCols.length === 0 || rows.length === 0) return null;
  const out: ReportRow = {};
  for (const c of totalCols) {
    if (c.kind === "money") {
      out[c.key] = rows.reduce((a, r) => a + Math.round(Number(r[c.key] ?? 0) * 100), 0) / 100;
    } else if (c.kind === "decimal") {
      out[c.key] = Math.round(rows.reduce((a, r) => a + Number(r[c.key] ?? 0), 0) * 1000) / 1000;
    } else {
      out[c.key] = rows.reduce((a, r) => a + Number(r[c.key] ?? 0), 0);
    }
  }
  const firstText = columns.find((c) => c.kind === "text");
  if (firstText) out[firstText.key] = `Total (${rows.length})`;
  return out;
}

const money = new Intl.NumberFormat("es-DO", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const decimal = new Intl.NumberFormat("es-DO", { maximumFractionDigits: 3 });
const int = new Intl.NumberFormat("es-DO", { maximumFractionDigits: 0 });

/** Minutos como "8:05" (horas:minutos) */
export function minutesToHhmm(min: number): string {
  const sign = min < 0 ? "-" : "";
  const abs = Math.abs(Math.round(min));
  return `${sign}${Math.floor(abs / 60)}:${String(abs % 60).padStart(2, "0")}`;
}

/** Texto de una celda para la pantalla y el PDF */
export function formatCell(kind: ColumnKind, value: ReportCell): string {
  if (value === null || value === undefined || value === "") return kind === "text" ? "" : "—";
  if (typeof value === "string" && kind === "text") return value;
  const n = Number(value);
  switch (kind) {
    case "money":
      return `RD$${money.format(n)}`;
    case "hours":
      return minutesToHhmm(n);
    case "decimal":
      return decimal.format(n);
    case "int":
      return int.format(n);
    default:
      return String(value);
  }
}

/** Valida el rango de fechas de un reporte. Devuelve un mensaje en español o null. */
export function validateRange(kind: ReportKind, from: string, to: string): string | null {
  const re = /^\d{4}-\d{2}-\d{2}$/;
  if (!re.test(from) || !re.test(to)) return "Elige las fechas del reporte";
  if (from > to) return "La fecha inicial debe ser antes de la final";
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000 + 1;
  if (days > REPORT_INFO[kind].maxDays) return `Este reporte permite hasta ${REPORT_INFO[kind].maxDays} días`;
  return null;
}

export function reportFileName(r: Pick<Report, "kind">, from: string, to: string, ext: "xlsx" | "pdf"): string {
  return `reporte-${r.kind}-${from}_${to}.${ext}`;
}
