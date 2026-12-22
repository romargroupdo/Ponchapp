"use server";

import { revalidatePath } from "next/cache";
import { recomputeForPunch } from "@/lib/attendance/recompute";
import { requireStaff } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { fromDb, fromZod, formToObject, type ActionState } from "@/lib/actions";
import { localInputToIso } from "@/lib/format";
import { correctPunchSchema, reviewPunchSchema, staffPunchSchema, voidPunchSchema } from "@/lib/validators";

type State = ActionState<unknown>;
const PATH = "/ponches";

export async function reviewPunch(id: string): Promise<State> {
  await requireStaff();
  const parsed = reviewPunchSchema.safeParse({ id });
  if (!parsed.success) return fromZod(parsed.error);
  const supabase = await createClient();
  const { error } = await supabase.rpc("review_punch", { p_punch_id: parsed.data.id });
  if (error) return fromDb(error);
  revalidatePath(PATH);
  return { ok: true, message: "Ponche marcado como revisado" };
}

export async function voidPunch(_prev: State, fd: FormData): Promise<State> {
  await requireStaff();
  const parsed = voidPunchSchema.safeParse(formToObject(fd));
  if (!parsed.success) return fromZod(parsed.error);
  const supabase = await createClient();
  const { error } = await supabase.rpc("void_punch", { p_punch_id: parsed.data.id, p_reason: parsed.data.reason });
  if (error) return fromDb(error);
  await recomputeForPunch(parsed.data.id);
  revalidatePath(PATH);
  return { ok: true, message: "Ponche anulado" };
}

export async function correctPunch(_prev: State, fd: FormData): Promise<State> {
  await requireStaff();
  const parsed = correctPunchSchema.safeParse(formToObject(fd));
  if (!parsed.success) return fromZod(parsed.error);
  const supabase = await createClient();
  const { data: before } = await supabase.from("punches").select("punched_at").eq("id", parsed.data.id).maybeSingle();
  const { error } = await supabase.rpc("correct_punch", {
    p_punch_id: parsed.data.id,
    p_new_time: localInputToIso(parsed.data.at),
    p_new_type: parsed.data.type,
    p_reason: parsed.data.reason,
  });
  if (error) return fromDb(error);
  await recomputeForPunch(parsed.data.id, before?.punched_at);
  revalidatePath(PATH);
  return { ok: true, message: "Ponche corregido" };
}

export async function addStaffPunch(_prev: State, fd: FormData): Promise<State> {
  await requireStaff();
  const parsed = staffPunchSchema.safeParse(formToObject(fd));
  if (!parsed.success) return fromZod(parsed.error);
  const supabase = await createClient();
  const { data: punchId, error } = await supabase.rpc("add_staff_punch", {
    p_employee_id: parsed.data.employeeId,
    p_at: localInputToIso(parsed.data.at),
    p_type: parsed.data.type,
    p_reason: parsed.data.reason,
  });
  if (error) return fromDb(error);
  if (punchId) await recomputeForPunch(punchId);
  revalidatePath(PATH);
  return { ok: true, message: "Ponche agregado" };
}
