"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin, requireStaff, type AuthContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { fromDb, fromZod, formToObject, type ActionState } from "@/lib/actions";
import { todayInTz } from "@/lib/format";
import { addDays } from "@/lib/engine/time";
import { CSV_MAX_BYTES, PRODUCTION_MAX_BACK_DAYS as MAX_BACK_DAYS, validateCsv, type CsvLookup, type CsvRowError, type CsvValidRow } from "@/lib/production/csv";
import { productionEntrySchema, productionGoalSchema, productionItemSchema } from "@/lib/validators";

type State = ActionState<unknown>;

function refresh() {
  revalidatePath("/produccion", "layout");
}

// ─── Catálogo (solo admin) ─────────────────────────────────────────────────
export async function saveItem(_prev: State, fd: FormData): Promise<State> {
  const ctx = await requireAdmin();
  const parsed = productionItemSchema.safeParse(formToObject(fd));
  if (!parsed.success) return fromZod(parsed.error);
  const i = parsed.data;
  const supabase = await createClient();
  const row = { company_id: ctx.company.id, code: i.code, name: i.name, unit: i.unit, rate_per_unit: i.ratePerUnit };
  const { error } = i.id ? await supabase.from("production_items").update(row).eq("id", i.id) : await supabase.from("production_items").insert(row);
  if (error) {
    if (error.code === "23505") return { ok: false, error: "Ya existe un producto con ese código.", fieldErrors: { code: ["Ya existe un producto con ese código"] } };
    return fromDb(error);
  }
  refresh();
  return { ok: true, message: i.id ? "Producto actualizado. La nueva tarifa aplica a los registros nuevos." : "Producto creado" };
}

export async function toggleItem(id: string, active: boolean): Promise<State> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("production_items").update({ active }).eq("id", id);
  if (error) return fromDb(error);
  refresh();
  return { ok: true, message: active ? "Producto activado" : "Producto desactivado" };
}

export async function deleteItem(id: string): Promise<State> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("production_items").delete().eq("id", id);
  if (error) {
    if (error.code === "23503") return { ok: false, error: "Este producto tiene producción registrada. Desactívalo en lugar de eliminarlo." };
    return fromDb(error);
  }
  refresh();
  return { ok: true, message: "Producto eliminado" };
}

// ─── Metas (solo admin) ────────────────────────────────────────────────────
export async function saveGoal(_prev: State, fd: FormData): Promise<State> {
  const ctx = await requireAdmin();
  const parsed = productionGoalSchema.safeParse(formToObject(fd));
  if (!parsed.success) return fromZod(parsed.error);
  const g = parsed.data;
  const supabase = await createClient();
  const row = {
    company_id: ctx.company.id,
    item_id: g.itemId,
    employee_id: g.scope === "employee" ? g.employeeId : null,
    department_id: g.scope === "department" ? g.departmentId : null,
    daily_target_qty: g.dailyTargetQty,
    bonus_type: g.bonusType,
    bonus_value: g.bonusValue,
    valid_from: g.validFrom,
    valid_to: g.validTo,
  };
  const { error } = g.id ? await supabase.from("production_goals").update(row).eq("id", g.id) : await supabase.from("production_goals").insert(row);
  if (error) return fromDb(error);
  refresh();
  return { ok: true, message: g.id ? "Meta actualizada" : "Meta creada" };
}

export async function toggleGoal(id: string, active: boolean): Promise<State> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("production_goals").update({ active }).eq("id", id);
  if (error) return fromDb(error);
  refresh();
  return { ok: true, message: active ? "Meta activada" : "Meta pausada" };
}

export async function deleteGoal(id: string): Promise<State> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("production_goals").delete().eq("id", id);
  if (error) return fromDb(error);
  refresh();
  return { ok: true, message: "Meta eliminada" };
}

// ─── Registro manual (admin y supervisor de la sucursal) ──────────────────
export async function saveEntry(_prev: State, fd: FormData): Promise<State> {
  const ctx = await requireStaff();
  const parsed = productionEntrySchema.safeParse(formToObject(fd));
  if (!parsed.success) return fromZod(parsed.error);
  const e = parsed.data;
  const today = todayInTz();
  if (e.workDate > today) return { ok: false, error: "Revisa los campos marcados.", fieldErrors: { workDate: ["La fecha no puede ser futura"] } };
  if (e.workDate < addDays(today, -MAX_BACK_DAYS)) {
    return { ok: false, error: "Revisa los campos marcados.", fieldErrors: { workDate: [`Máximo ${MAX_BACK_DAYS} días atrás`] } };
  }
  const supabase = await createClient();
  const row = { employee_id: e.employeeId, item_id: e.itemId, work_date: e.workDate, quantity: e.quantity, note: e.note };
  const { error, count } = e.id
    ? await supabase.from("production_entries").update(row, { count: "exact" }).eq("id", e.id)
    : await supabase
        .from("production_entries")
        // branch_id y rate_snapshot los pone el trigger (sucursal del empleado y tarifa del catálogo)
        .insert({ ...row, company_id: ctx.company.id, branch_id: ctx.branchIds?.[0] ?? "00000000-0000-0000-0000-000000000000", rate_snapshot: 0, source: "manual" }, { count: "exact" });
  if (error) return fromDb(error);
  if (e.id && !count) return { ok: false, error: "No tienes permiso para cambiar este registro." };
  refresh();
  return { ok: true, message: e.id ? "Registro actualizado" : "Producción registrada" };
}

export async function deleteEntry(id: string): Promise<State> {
  await requireStaff();
  const supabase = await createClient();
  const { error, count } = await supabase.from("production_entries").delete({ count: "exact" }).eq("id", id);
  if (error) return fromDb(error);
  if (!count) return { ok: false, error: "No tienes permiso para eliminar este registro." };
  refresh();
  return { ok: true, message: "Registro eliminado" };
}

// ─── Importación CSV ───────────────────────────────────────────────────────
export type ImportPreview = {
  fileError: string | null;
  total: number;
  validCount: number;
  errors: CsvRowError[];
  sample: CsvValidRow[];
  totalQuantity: number;
};

async function validateForCompany(ctx: AuthContext, text: string) {
  const supabase = await createClient();
  const today = todayInTz();
  // RLS: el supervisor solo encuentra a los empleados de su sucursal
  const [{ data: employees }, { data: items }] = await Promise.all([
    supabase.from("employees").select("id, code, cedula, hire_date, first_name, last_name").eq("company_id", ctx.company.id).eq("status", "active"),
    supabase.from("production_items").select("id, code, name, active").eq("company_id", ctx.company.id),
  ]);
  const toEmp = (e: NonNullable<typeof employees>[number]) => ({ id: e.id, hireDate: e.hire_date, name: `${e.first_name} ${e.last_name}` });
  const lookup: CsvLookup = {
    employeesByCode: new Map((employees ?? []).map((e) => [e.code.toUpperCase(), toEmp(e)])),
    employeesByCedula: new Map((employees ?? []).map((e) => [e.cedula, toEmp(e)])),
    itemsByCode: new Map((items ?? []).map((i) => [i.code.toUpperCase(), { id: i.id, active: i.active, name: i.name }])),
    today,
    minDate: addDays(today, -MAX_BACK_DAYS),
  };
  // Primera pasada para saber qué empleados y fechas trae; luego se busca lo ya registrado
  const first = validateCsv(text, lookup);
  if (first.fileError || first.valid.length === 0) return first;
  const dates = first.valid.map((r) => r.workDate).sort();
  const empIds = [...new Set(first.valid.map((r) => r.employeeId))];
  const existing = new Set<string>();
  for (let i = 0; i < empIds.length; i += 200) {
    const { data } = await supabase
      .from("production_entries")
      .select("employee_id, item_id, work_date")
      .in("employee_id", empIds.slice(i, i + 200))
      .gte("work_date", dates[0])
      .lte("work_date", dates[dates.length - 1])
      .limit(50000);
    for (const r of data ?? []) existing.add(`${r.employee_id}|${r.item_id}|${r.work_date}`);
  }
  return validateCsv(text, { ...lookup, existing });
}

function checkText(text: unknown): string | null {
  if (typeof text !== "string") return "Archivo inválido";
  if (text.length > CSV_MAX_BYTES) return "El archivo pasa de 2 MB.";
  return null;
}

export async function previewImport(text: string): Promise<ImportPreview> {
  const ctx = await requireStaff();
  const bad = checkText(text);
  if (bad) return { fileError: bad, total: 0, validCount: 0, errors: [], sample: [], totalQuantity: 0 };
  const v = await validateForCompany(ctx, text);
  return {
    fileError: v.fileError,
    total: v.total,
    validCount: v.valid.length,
    errors: v.errors.slice(0, 1000),
    sample: v.valid.slice(0, 50),
    totalQuantity: Math.round(v.valid.reduce((a, r) => a + r.quantity, 0) * 100) / 100,
  };
}

export async function commitImport(text: string, fileName: string): Promise<State> {
  const ctx = await requireStaff();
  const bad = checkText(text);
  if (bad) return { ok: false, error: bad };
  // Se valida otra vez: el archivo o los datos pudieron cambiar desde la vista previa
  const v = await validateForCompany(ctx, text);
  if (v.fileError) return { ok: false, error: v.fileError };
  if (v.valid.length === 0) return { ok: false, error: "No hay filas válidas para importar." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("import_production", {
    p_company_id: ctx.company.id,
    p_file_name: (fileName || "produccion.csv").slice(0, 200),
    p_total: v.total,
    p_errors: v.errors.map((e) => ({ row: e.row, errors: e.errors })),
    p_rows: v.valid.map((r) => ({ employee_id: r.employeeId, item_id: r.itemId, work_date: r.workDate, quantity: r.quantity, note: r.note })),
  });
  if (error) return fromDb(error);
  refresh();
  const inserted = (data as { inserted: number }).inserted;
  return {
    ok: true,
    message: `Se importaron ${inserted} fila${inserted === 1 ? "" : "s"}${v.errors.length ? `; ${v.errors.length} con errores no se importaron` : ""}.`,
  };
}
