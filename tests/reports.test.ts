import { describe, expect, it } from "vitest";
import { computeTotals, formatCell, minutesToHhmm, reportFileName, validateRange, type ReportColumn } from "@/lib/reports/types";

const cols: ReportColumn[] = [
  { key: "employee", label: "Empleado", kind: "text" },
  { key: "days", label: "Días", kind: "int", total: true },
  { key: "min", label: "Horas", kind: "hours", total: true },
  { key: "qty", label: "Cantidad", kind: "decimal", total: true },
  { key: "net", label: "Neto", kind: "money", total: true },
  { key: "rate", label: "Tarifa", kind: "money" },
];

describe("computeTotals", () => {
  it("suma solo las columnas marcadas y etiqueta la primera de texto", () => {
    const t = computeTotals(cols, [
      { employee: "Ana", days: 5, min: 2406, qty: 0.1, net: 0.1, rate: 120 },
      { employee: "Luis", days: 4, min: 3450, qty: 0.2, net: 0.2, rate: 120 },
    ]);
    expect(t).toEqual({ employee: "Total (2)", days: 9, min: 5856, qty: 0.3, net: 0.3 });
  });

  it("no acumula error de punto flotante en pesos", () => {
    const rows = Array.from({ length: 10 }, () => ({ employee: "x", days: 0, min: 0, qty: 0, net: 0.1 }));
    expect(computeTotals(cols, rows)?.net).toBe(1);
  });

  it("devuelve null sin filas o sin columnas sumables", () => {
    expect(computeTotals(cols, [])).toBeNull();
    expect(computeTotals([{ key: "a", label: "A", kind: "text" }], [{ a: "x" }])).toBeNull();
  });
});

describe("formatCell", () => {
  it("formatea cada tipo en español", () => {
    expect(formatCell("money", 1234.5)).toBe("RD$1,234.50");
    expect(formatCell("hours", 2406)).toBe("40:06");
    expect(formatCell("int", 33)).toBe("33");
    expect(formatCell("text", "Ana")).toBe("Ana");
  });
  it("muestra un guion para valores vacíos numéricos", () => {
    expect(formatCell("money", null)).toBe("—");
    expect(formatCell("text", null)).toBe("");
  });
});

describe("minutesToHhmm", () => {
  it("convierte minutos en horas:minutos", () => {
    expect(minutesToHhmm(0)).toBe("0:00");
    expect(minutesToHhmm(65)).toBe("1:05");
    expect(minutesToHhmm(810)).toBe("13:30");
    expect(minutesToHhmm(-30)).toBe("-0:30");
  });
});

describe("validateRange", () => {
  it("acepta un rango válido", () => {
    expect(validateRange("asistencia", "2026-12-14", "2026-12-20")).toBeNull();
  });
  it("rechaza fechas inválidas o invertidas", () => {
    expect(validateRange("asistencia", "", "2026-12-20")).toMatch(/fechas/);
    expect(validateRange("asistencia", "2026-12-20", "2026-12-14")).toMatch(/antes/);
  });
  it("respeta el máximo de días de cada reporte", () => {
    expect(validateRange("asistencia", "2026-01-01", "2026-12-20")).toMatch(/93 días/);
    expect(validateRange("asistencia", "2026-10-01", "2026-12-31")).toBeNull(); // 92 días
    expect(validateRange("nomina", "2026-01-01", "2026-12-31")).toBeNull();
  });
});

describe("reportFileName", () => {
  it("arma el nombre del archivo", () => {
    expect(reportFileName({ kind: "ponches" }, "2026-12-14", "2026-12-20", "xlsx")).toBe("reporte-ponches-2026-12-14_2026-12-20.xlsx");
  });
});
