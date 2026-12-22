"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin, requireStaff } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { recomputeAttendance } from "@/lib/attendance/recompute";
import { addDays } from "@/lib/engine/time";
import { fromDb, fromZod, formToObject, type ActionState } from "@/lib/actions";
import { todayInTz } from "@/lib/format";
import { assignShiftSchema, holidaySchema, leaveSchema, shiftSchema } from "@/lib/validators";

type State = ActionState<unknown>;

/** Hasta dónde hacia atrás se recalcula automáticamente después de un cambio */
const MAX_BACK_DAYS = 62;

async function recomputeSince(companyId: string, from: string, employeeIds?: string[], until?: string) {
  const today = todayInTz();
  const floor = addDays(today, -MAX_BACK_DAYS);
  const start = from < floor ? floor : from;
  const end = until && until < today ? until : today;
  if (start > end) return;
  try {
    await recomputeAttendance({ companyId, from: start, to: end, employeeIds });
  } catch (e) {
    console.error("No se pudo recalcular la asistencia", e);
  }
}

function refresh() {
  revalidatePath("/horarios", "layout");
  revalidatePath("/");
}

// ─── Turnos (solo admin) ───────────────────────────────────────────────────
export async function saveShift(_prev: State, fd: FormData): Promise<State> {
  const ctx = await requireAdmin();
  const parsed = shiftSchema.safeParse({
    ...formToObject(fd),
    days: fd.getAll("days"),
    lunchPaid: fd.get("lunchPaid") === "on",
  });
  if (!parsed.success) return fromZod(parsed.error);
  const s = parsed.data;
  const row = {
    company_id: ctx.company.id,
    name: s.name,
    start_time: s.startTime,
    end_time: s.endTime,
    days_of_week: [...new Set(s.days)].sort(),
    late_tolerance_min: s.lateToleranceMin,
    early_leave_tolerance_min: s.earlyLeaveToleranceMin,
    lunch_minutes: s.lunchMinutes,
    lunch_paid: s.lunchPaid,
    color: s.color,
  };
  const supabase = await createClient();
  const { error } = s.id
    ? await supabase.from("shifts").update(row).eq("id", s.id)
    : await supabase.from("shifts").insert(row);
  if (error) {
    if (error.code === "23505") return { ok: false, error: "Ya existe un turno con ese nombre.", fieldErrors: { name: ["Ya existe un turno con ese nombre"] } };
    return fromDb(error);
  }
  if (s.id) {
    // Un turno editado cambia los cálculos de quienes lo tienen (últimas semanas)
    const { data: assigned } = await supabase.from("employee_shifts").select("employee_id").eq("shift_id", s.id);
    const ids = [...new Set((assigned ?? []).map((a) => a.employee_id))];
    if (ids.length) await recomputeSince(ctx.company.id, addDays(todayInTz(), -14), ids);
  }
  refresh();
  return { ok: true, message: s.id ? "Turno actualizado" : "Turno creado" };
}

export async function toggleShift(id: string, active: boolean): Promise<State> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("shifts").update({ active }).eq("id", id);
  if (error) return fromDb(error);
  refresh();
  return { ok: true, message: active ? "Turno activado" : "Turno desactivado" };
}

export async function deleteShift(id: string): Promise<State> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("shifts").delete().eq("id", id);
  if (error) {
    if (error.code === "23503") return { ok: false, error: "Este turno tiene o tuvo empleados asignados. Desactívalo en lugar de eliminarlo." };
    return fromDb(error);
  }
  refresh();
  return { ok: true, message: "Turno eliminado" };
}

export async function assignShift(_prev: State, fd: FormData): Promise<State> {
  const ctx = await requireStaff();
  const parsed = assignShiftSchema.safeParse({ ...formToObject(fd), employeeIds: fd.getAll("employeeIds") });
  if (!parsed.success) return fromZod(parsed.error);
  const { employeeIds, shiftId, from } = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("assign_shift", {
    p_employee_ids: employeeIds,
    p_shift_id: shiftId as string,
    p_from: from,
  });
  if (error) return fromDb(error);
  await recomputeSince(ctx.company.id, from, employeeIds);
  refresh();
  const n = data ?? employeeIds.length;
  return { ok: true, message: shiftId ? `Turno asignado a ${n} empleado${n === 1 ? "" : "s"}` : `Turno quitado a ${n} empleado${n === 1 ? "" : "s"}` };
}

// ─── Permisos y vacaciones (admin y supervisor de la sucursal) ─────────────
export async function saveLeave(_prev: State, fd: FormData): Promise<State> {
  const ctx = await requireStaff();
  const parsed = leaveSchema.safeParse({ ...formToObject(fd), paid: fd.get("paid") === "on" });
  if (!parsed.success) return fromZod(parsed.error);
  const l = parsed.data;
  const supabase = await createClient();
  const row = {
    company_id: ctx.company.id,
    employee_id: l.employeeId,
    type: l.type,
    start_date: l.startDate,
    end_date: l.endDate,
    paid: l.paid,
    note: l.note,
    approved_by: ctx.user.id,
  };
  let previous: { start_date: string; end_date: string } | null = null;
  if (l.id) {
    const { data } = await supabase.from("leaves").select("start_date, end_date").eq("id", l.id).maybeSingle();
    previous = data;
  }
  const { error } = l.id ? await supabase.from("leaves").update(row).eq("id", l.id) : await supabase.from("leaves").insert(row);
  if (error) return fromDb(error);
  const start = previous && previous.start_date < l.startDate ? previous.start_date : l.startDate;
  const end = previous && previous.end_date > l.endDate ? previous.end_date : l.endDate;
  await recomputeSince(ctx.company.id, start, [l.employeeId], end);
  refresh();
  return { ok: true, message: l.id ? "Permiso actualizado" : "Permiso registrado" };
}

export async function deleteLeave(id: string): Promise<State> {
  const ctx = await requireStaff();
  const supabase = await createClient();
  const { data: leave } = await supabase.from("leaves").select("employee_id, start_date, end_date").eq("id", id).maybeSingle();
  if (!leave) return { ok: false, error: "Permiso no encontrado" };
  const { error, count } = await supabase.from("leaves").delete({ count: "exact" }).eq("id", id);
  if (error) return fromDb(error);
  if (!count) return { ok: false, error: "No tienes permiso para eliminar este registro." };
  await recomputeSince(ctx.company.id, leave.start_date, [leave.employee_id], leave.end_date);
  refresh();
  return { ok: true, message: "Permiso eliminado" };
}

// ─── Feriados de la empresa (solo admin; los nacionales son de solo lectura) ─
export async function saveHoliday(_prev: State, fd: FormData): Promise<State> {
  const ctx = await requireAdmin();
  const parsed = holidaySchema.safeParse(formToObject(fd));
  if (!parsed.success) return fromZod(parsed.error);
  const h = parsed.data;
  const supabase = await createClient();
  const row = { company_id: ctx.company.id, date: h.date, name: h.name, surcharge_pct: h.surchargePct, verified: true };
  const { error } = h.id ? await supabase.from("holidays").update(row).eq("id", h.id) : await supabase.from("holidays").insert(row);
  if (error) {
    if (error.code === "23505") return { ok: false, error: "La empresa ya tiene un feriado en esa fecha.", fieldErrors: { date: ["Ya hay un feriado de la empresa en esa fecha"] } };
    return fromDb(error);
  }
  await recomputeSince(ctx.company.id, h.date, undefined, addDays(h.date, 7));
  refresh();
  return { ok: true, message: "Feriado guardado" };
}

export async function deleteHoliday(id: string): Promise<State> {
  const ctx = await requireAdmin();
  const supabase = await createClient();
  const { data: h } = await supabase.from("holidays").select("date, company_id").eq("id", id).maybeSingle();
  if (!h?.company_id) return { ok: false, error: "Los feriados nacionales no se pueden eliminar." };
  const { error } = await supabase.from("holidays").delete().eq("id", id);
  if (error) return fromDb(error);
  await recomputeSince(ctx.company.id, h.date, undefined, addDays(h.date, 7));
  refresh();
  return { ok: true, message: "Feriado eliminado" };
}

// ─── Recalcular manualmente ────────────────────────────────────────────────
export async function recomputeRange(from: string, to: string): Promise<State> {
  const ctx = await requireStaff();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) {
    return { ok: false, error: "Rango de fechas inválido" };
  }
  if (addDays(from, 93) < to) return { ok: false, error: "Recalcula como máximo 3 meses a la vez" };
  try {
    // Un supervisor solo recalcula sus sucursales
    const branches = ctx.branchIds;
    if (branches === null) {
      await recomputeAttendance({ companyId: ctx.company.id, from, to });
    } else {
      for (const branchId of branches) await recomputeAttendance({ companyId: ctx.company.id, from, to, branchId });
    }
  } catch (e) {
    console.error(e);
    return { ok: false, error: "No se pudo recalcular. Intenta de nuevo." };
  }
  refresh();
  return { ok: true, message: "Asistencia recalculada" };
}
