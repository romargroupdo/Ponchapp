import "server-only";
import writeXlsxFile, { type Row } from "write-excel-file/node";
import { formatInTz } from "@/lib/format";
import type { Report, ReportCell, ReportColumn } from "./types";

const HEADER = { fontWeight: "bold" as const, backgroundColor: "#FFD43B", color: "#1B2440" };

function cell(col: ReportColumn, value: ReportCell, bold = false) {
  const weight = bold ? { fontWeight: "bold" as const } : {};
  if (value === null || value === undefined || value === "") return null;
  switch (col.kind) {
    case "money":
      return { value: Number(value), type: Number, format: "#,##0.00", ...weight };
    case "hours":
      // Minutos → horas con 2 decimales (sumables en Excel)
      return { value: Math.round((Number(value) / 60) * 100) / 100, type: Number, format: "0.00", ...weight };
    case "decimal":
      return { value: Number(value), type: Number, format: "#,##0.###", ...weight };
    case "int":
      return { value: Number(value), type: Number, format: "0", ...weight };
    default:
      // Texto: evita que Excel interprete "=..." como fórmula
      return { value: String(value).replace(/^([=+\-@])/, "'$1"), type: String, ...weight };
  }
}

/** Reporte en una hoja de Excel: título, filtros, encabezados, filas y totales. */
export async function reportToXlsx(report: Report): Promise<Buffer> {
  const label = (c: ReportColumn) => (c.kind === "hours" ? `${c.label} (h)` : c.label);
  const data: Row[] = [
    [{ value: report.title, fontWeight: "bold", fontSize: 14 }],
    [report.subtitle],
    [`Generado ${formatInTz(report.generatedAt, "d MMM yyyy, h:mm a")}${report.truncated ? " · recortado a las primeras filas" : ""}`],
    [],
    report.columns.map((c) => ({ value: label(c), ...HEADER })),
    ...report.rows.map((r) => report.columns.map((c) => cell(c, r[c.key]))),
  ];
  if (report.totals) {
    const totals = report.totals;
    data.push(report.columns.map((c) => cell(c, totals[c.key] ?? null, true)));
  }
  const columns = report.columns.map((c) => ({ width: c.kind === "text" ? (c.key === "employee" || c.key === "item" ? 28 : 16) : 14 }));
  return (await writeXlsxFile(data, { columns, sheet: "Reporte", stickyRowsCount: 5 }).toBuffer()) as Buffer;
}
