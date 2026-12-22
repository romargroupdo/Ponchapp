/**
 * Importación de producción desde CSV: lectura del archivo y validación fila por fila.
 * Sin dependencias de la base: el servidor le pasa los catálogos ya cargados.
 */

export const CSV_MAX_ROWS = 5000;
export const CSV_MAX_BYTES = 2 * 1024 * 1024;
/** Hasta cuántos días atrás se puede registrar o importar producción */
export const PRODUCTION_MAX_BACK_DAYS = 92;

/** Lee CSV (RFC 4180): comillas, comillas dobles escapadas, saltos de línea dentro de comillas, BOM. */
export function parseCsv(text: string, delimiter?: string): string[][] {
  const src = text.replace(/^\uFEFF/, "");
  const delim = delimiter ?? detectDelimiter(src);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inQuotes) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += c;
    } else if (c === '"' && field === "") {
      inQuotes = true;
    } else if (c === delim) {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  // Ignora líneas totalmente vacías
  return rows.filter((r) => r.some((f) => f.trim() !== ""));
}

/** Coma, punto y coma (Excel en español) o tabulador, según cuál aparece más en la primera línea. */
export function detectDelimiter(text: string): string {
  const first = text.split(/\r?\n/, 1)[0] ?? "";
  const count = (d: string) => first.split(d).length - 1;
  return [";", "\t", ","].reduce((best, d) => (count(d) > count(best) ? d : best), ",");
}

const strip = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");

const HEADER_ALIASES: Record<CsvField, string[]> = {
  date: ["fecha", "date", "dia", "fecha_trabajo"],
  employee: ["empleado", "codigo_empleado", "cod_empleado", "cedula", "employee", "codigo"],
  item: ["producto", "codigo_producto", "cod_producto", "tarea", "item", "articulo"],
  quantity: ["cantidad", "qty", "quantity", "unidades", "cant"],
  note: ["nota", "notas", "comentario", "observacion", "note"],
};
export type CsvField = "date" | "employee" | "item" | "quantity" | "note";
export const REQUIRED_FIELDS: CsvField[] = ["date", "employee", "item", "quantity"];
export const FIELD_LABEL: Record<CsvField, string> = { date: "fecha", employee: "empleado", item: "producto", quantity: "cantidad", note: "nota" };

/** Posición de cada columna según el encabezado. */
export function mapHeaders(header: string[]): { map: Partial<Record<CsvField, number>>; missing: CsvField[] } {
  const map: Partial<Record<CsvField, number>> = {};
  header.forEach((h, i) => {
    const key = strip(h);
    for (const [field, aliases] of Object.entries(HEADER_ALIASES) as [CsvField, string[]][]) {
      if (map[field] === undefined && aliases.includes(key)) map[field] = i;
    }
  });
  return { map, missing: REQUIRED_FIELDS.filter((f) => map[f] === undefined) };
}

/** "2026-12-14", "14/12/2026", "14-12-2026", "4/1/2026" → "YYYY-MM-DD" o null */
export function parseDate(raw: string): string | null {
  const s = raw.trim();
  let y: number, m: number, d: number;
  let match = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (match) [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else if ((match = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/))) [d, m, y] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return dt.toISOString().slice(0, 10);
}

/**
 * Cantidad: "120", "12.5", "1,250.75", "12,5" (coma decimal) → número con máximo 2 decimales.
 * "1,250" se toma como mil doscientos cincuenta (coma de miles con 3 dígitos).
 */
export function parseQuantity(raw: string): number | null {
  let s = raw.trim().replace(/\s/g, "");
  if (!s) return null;
  if (s.includes(",") && s.includes(".")) s = s.replace(/,/g, "");
  else if (s.includes(",")) s = /^\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, "") : s.replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  if (Math.round(n * 100) / 100 !== n) return null;
  return n;
}

export type CsvLookup = {
  /** Código de empleado (en mayúsculas) → empleado */
  employeesByCode: Map<string, { id: string; hireDate: string; name: string }>;
  /** Cédula (solo dígitos) → empleado */
  employeesByCedula: Map<string, { id: string; hireDate: string; name: string }>;
  /** Código de producto (en mayúsculas) → producto */
  itemsByCode: Map<string, { id: string; active: boolean; name: string }>;
  today: string;
  /** Fecha más antigua permitida */
  minDate: string;
  /** Combinaciones ya registradas en la base: "employeeId|itemId|date" */
  existing?: Set<string>;
};

export type CsvValidRow = { row: number; employeeId: string; employeeName: string; itemId: string; itemName: string; workDate: string; quantity: number; note: string | null };
export type CsvRowError = { row: number; errors: string[]; raw: string[] };
export type CsvValidation = {
  total: number;
  valid: CsvValidRow[];
  errors: CsvRowError[];
  /** Problema con el archivo completo (encabezado, tamaño) */
  fileError: string | null;
};

/** Valida todas las filas. `row` es el número de línea en el archivo (el encabezado es la 1). */
export function validateCsv(text: string, lookup: CsvLookup): CsvValidation {
  const empty = (fileError: string): CsvValidation => ({ total: 0, valid: [], errors: [], fileError });
  if (new Blob([text]).size > CSV_MAX_BYTES) return empty("El archivo pasa de 2 MB.");
  const rows = parseCsv(text);
  if (rows.length === 0) return empty("El archivo está vacío.");
  const { map, missing } = mapHeaders(rows[0]);
  if (missing.length) {
    return empty(`Faltan columnas en el encabezado: ${missing.map((f) => FIELD_LABEL[f]).join(", ")}. Usa la plantilla.`);
  }
  const data = rows.slice(1);
  if (data.length === 0) return empty("El archivo no tiene filas de datos.");
  if (data.length > CSV_MAX_ROWS) return empty(`Máximo ${CSV_MAX_ROWS} filas por archivo (tiene ${data.length}).`);

  const valid: CsvValidRow[] = [];
  const errors: CsvRowError[] = [];
  const seen = new Map<string, number>();
  const cell = (r: string[], f: CsvField) => (map[f] === undefined ? "" : (r[map[f]!] ?? "").trim());

  data.forEach((r, i) => {
    const row = i + 2;
    const errs: string[] = [];

    const rawDate = cell(r, "date");
    const date = parseDate(rawDate);
    if (!rawDate) errs.push("Falta la fecha");
    else if (!date) errs.push(`Fecha inválida "${rawDate}" (usa AAAA-MM-DD o DD/MM/AAAA)`);
    else if (date > lookup.today) errs.push("La fecha es futura");
    else if (date < lookup.minDate) errs.push(`La fecha es anterior al ${lookup.minDate} (demasiado antigua)`);

    const rawEmp = cell(r, "employee");
    const digits = rawEmp.replace(/\D/g, "");
    const emp = lookup.employeesByCode.get(rawEmp.toUpperCase()) ?? (digits.length === 11 ? lookup.employeesByCedula.get(digits) : undefined);
    if (!rawEmp) errs.push("Falta el empleado");
    else if (!emp) errs.push(`Empleado "${rawEmp}" no encontrado (usa su código o cédula)`);
    else if (date && date < emp.hireDate) errs.push("La fecha es anterior al ingreso del empleado");

    const rawItem = cell(r, "item");
    const item = lookup.itemsByCode.get(rawItem.toUpperCase());
    if (!rawItem) errs.push("Falta el producto");
    else if (!item) errs.push(`Producto "${rawItem}" no existe en el catálogo`);
    else if (!item.active) errs.push(`El producto "${rawItem}" está inactivo`);

    const rawQty = cell(r, "quantity");
    const qty = parseQuantity(rawQty);
    if (!rawQty) errs.push("Falta la cantidad");
    else if (qty === null) errs.push(`Cantidad inválida "${rawQty}"`);
    else if (qty <= 0) errs.push("La cantidad debe ser mayor que 0");
    else if (qty > 1_000_000) errs.push("La cantidad es demasiado grande");

    const note = cell(r, "note");
    if (note.length > 200) errs.push("La nota pasa de 200 caracteres");

    if (errs.length === 0 && emp && item && date && qty !== null) {
      const key = `${emp.id}|${item.id}|${date}`;
      const prev = seen.get(key);
      if (prev) errs.push(`Repetida: la fila ${prev} tiene el mismo empleado, producto y fecha`);
      else if (lookup.existing?.has(key)) errs.push("Ya hay producción de este producto ese día para este empleado (¿archivo ya importado?)");
      else seen.set(key, row);
    }

    if (errs.length) errors.push({ row, errors: errs, raw: r });
    else valid.push({ row, employeeId: emp!.id, employeeName: emp!.name, itemId: item!.id, itemName: item!.name, workDate: date!, quantity: qty!, note: note || null });
  });

  return { total: data.length, valid, errors, fileError: null };
}

/** Escapa un valor para CSV (separado por comas). */
export function csvCell(v: string | number | null | undefined): string {
  let s = v === null || v === undefined ? "" : String(v);
  // Evita que Excel interprete el texto como fórmula (inyección CSV)
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export const CSV_TEMPLATE = "fecha,empleado,producto,cantidad,nota\n2026-12-14,E0001,CAJA,120,\n14/12/2026,40200000020,CAJA,95.5,Turno de la tarde\n";
