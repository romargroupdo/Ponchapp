import { describe, expect, it } from "vitest";
import { csvCell, detectDelimiter, mapHeaders, parseCsv, parseDate, parseQuantity, validateCsv, type CsvLookup } from "@/lib/production/csv";

const lookup = (): CsvLookup => ({
  employeesByCode: new Map([
    ["E0001", { id: "ana", hireDate: "2024-02-01", name: "Ana" }],
    ["E0003", { id: "maria", hireDate: "2026-12-10", name: "María" }],
  ]),
  employeesByCedula: new Map([["40200000020", { id: "luis", hireDate: "2023-06-15", name: "Luis" }]]),
  itemsByCode: new Map([
    ["CAJA", { id: "caja", active: true, name: "Caja" }],
    ["VIEJO", { id: "viejo", active: false, name: "Viejo" }],
  ]),
  today: "2026-12-21",
  minDate: "2026-09-01",
  existing: new Set(["ana|caja|2026-12-01"]),
});

describe("lectura de CSV", () => {
  it("comillas, comas dentro de comillas, comillas escapadas, CRLF y BOM", () => {
    const rows = parseCsv('\uFEFFa,b,c\r\n"1,5","dijo ""hola""",x\r\n\r\n3,4,"línea\nnueva"\n');
    expect(rows).toEqual([
      ["a", "b", "c"],
      ["1,5", 'dijo "hola"', "x"],
      ["3", "4", "línea\nnueva"],
    ]);
  });
  it("detecta punto y coma (Excel en español) y tabulador", () => {
    expect(detectDelimiter("fecha;empleado;producto;cantidad\n")).toBe(";");
    expect(detectDelimiter("fecha\templeado\tproducto\n")).toBe("\t");
    expect(detectDelimiter("fecha,empleado\n")).toBe(",");
  });
  it("encabezados con acentos, mayúsculas y alias", () => {
    const { map, missing } = mapHeaders(["Fecha", "Código Empleado", "PRODUCTO", "Cantidad", "Notas"]);
    expect(missing).toEqual([]);
    expect(map).toEqual({ date: 0, employee: 1, item: 2, quantity: 3, note: 4 });
    expect(mapHeaders(["fecha", "empleado"]).missing).toEqual(["item", "quantity"]);
  });
  it("fechas", () => {
    expect(parseDate("2026-12-14")).toBe("2026-12-14");
    expect(parseDate("14/12/2026")).toBe("2026-12-14");
    expect(parseDate("4-1-2026")).toBe("2026-01-04");
    expect(parseDate("31/02/2026")).toBeNull();
    expect(parseDate("12/14/2026")).toBeNull();
    expect(parseDate("ayer")).toBeNull();
  });
  it("cantidades", () => {
    expect(parseQuantity("120")).toBe(120);
    expect(parseQuantity("12.5")).toBe(12.5);
    expect(parseQuantity("12,5")).toBe(12.5);
    expect(parseQuantity("1,250")).toBe(1250);
    expect(parseQuantity("1,250.75")).toBe(1250.75);
    expect(parseQuantity("-3")).toBeNull();
    expect(parseQuantity("1.234")).toBeNull(); // más de 2 decimales
    expect(parseQuantity("diez")).toBeNull();
  });
  it("escapa celdas peligrosas al exportar", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell('a,"b"')).toBe('"a,""b"""');
    expect(csvCell(12)).toBe("12");
  });
});

describe("validación por fila", () => {
  it("reporta cada problema con su número de línea", () => {
    const csv = [
      "fecha;empleado;producto;cantidad;nota",
      "2026-12-14;E0001;CAJA;120;", // 2 ok
      "14/12/2026;402-0000002-0;caja;95,5;tarde", // 3 ok (cédula con guiones, producto en minúscula)
      "2026-12-14;E0001;CAJA;10;", // 4 repetida de la 2
      "2027-01-05;E0001;CAJA;10;", // 5 futura
      "2026-12-14;E9999;CAJA;10;", // 6 empleado no existe
      "2026-12-14;E0001;NADA;10;", // 7 producto no existe
      "2026-12-14;E0001;VIEJO;10;", // 8 producto inactivo
      "2026-12-14;E0001;CAJA;0;", // 9 cantidad 0 (y no choca con la 2 por tener error)
      "2026-12-01;E0001;CAJA;5;", // 10 ya existe en la base
      "2026-12-05;E0003;CAJA;5;", // 11 antes del ingreso
      ";;;;", // vacía → se ignora
      "2026-08-01;E0001;CAJA;5;", // 12 demasiado antigua
      "x;;CAJA;abc;", // 13 varios errores
    ].join("\n");
    const v = validateCsv(csv, lookup());
    expect(v.fileError).toBeNull();
    expect(v.total).toBe(12);
    expect(v.valid.map((r) => r.row)).toEqual([2, 3]);
    expect(v.valid[1]).toMatchObject({ employeeId: "luis", quantity: 95.5, note: "tarde", workDate: "2026-12-14" });
    const byRow = Object.fromEntries(v.errors.map((e) => [e.row, e.errors]));
    expect(byRow[4][0]).toMatch(/Repetida: la fila 2/);
    expect(byRow[5]).toEqual(["La fecha es futura"]);
    expect(byRow[6][0]).toMatch(/E9999.*no encontrado/);
    expect(byRow[7][0]).toMatch(/no existe en el catálogo/);
    expect(byRow[8][0]).toMatch(/inactivo/);
    expect(byRow[9]).toEqual(["La cantidad debe ser mayor que 0"]);
    expect(byRow[10][0]).toMatch(/ya importado/);
    expect(byRow[11]).toEqual(["La fecha es anterior al ingreso del empleado"]);
    expect(byRow[12][0]).toMatch(/demasiado antigua/);
    expect(byRow[13]).toHaveLength(3);
  });

  it("errores del archivo completo", () => {
    expect(validateCsv("", lookup()).fileError).toMatch(/vacío/);
    expect(validateCsv("fecha,empleado,cantidad\n", lookup()).fileError).toMatch(/Faltan columnas.*producto/);
    expect(validateCsv("fecha,empleado,producto,cantidad\n", lookup()).fileError).toMatch(/no tiene filas/);
  });

  it("100 filas: valida rápido y separa buenas y malas", () => {
    const lines = ["fecha,empleado,producto,cantidad"];
    for (let i = 0; i < 100; i++) {
      const day = String(1 + (i % 20)).padStart(2, "0");
      lines.push(i % 10 === 0 ? `2026-12-${day},E0001,CAJA,abc` : `2026-12-${day},${i % 2 ? "E0001" : "40200000020"},CAJA,${10 + i}`);
    }
    const v = validateCsv(lines.join("\n"), { ...lookup(), existing: new Set() });
    expect(v.total).toBe(100);
    expect(v.errors.length + v.valid.length).toBe(100);
    expect(v.errors.every((e) => e.errors.length > 0)).toBe(true);
  });
});
