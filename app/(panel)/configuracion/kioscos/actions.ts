"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { fromDb, fromZod, formToObject, type ActionState } from "@/lib/actions";
import { deviceResetSchema, deviceSchema } from "@/lib/validators";

type State = ActionState<unknown>;
const PATH = "/configuracion/kioscos";

export async function createDevice(_prev: State, fd: FormData): Promise<ActionState<{ pairingCode: string }>> {
  await requireAdmin();
  const parsed = deviceSchema.safeParse(formToObject(fd));
  if (!parsed.success) return fromZod(parsed.error);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_device", {
    p_branch_id: parsed.data.branchId,
    p_name: parsed.data.name,
    p_pin: parsed.data.pin,
  });
  if (error) return fromDb(error);
  revalidatePath(PATH);
  const r = data as { pairing_code: string };
  return { ok: true, data: { pairingCode: r.pairing_code } };
}

export async function resetDevice(_prev: State, fd: FormData): Promise<ActionState<{ pairingCode: string }>> {
  await requireAdmin();
  const parsed = deviceResetSchema.safeParse(formToObject(fd));
  if (!parsed.success) return fromZod(parsed.error);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("reset_device", {
    p_device_id: parsed.data.id,
    p_new_pin: parsed.data.pin ?? undefined,
  });
  if (error) return fromDb(error);
  revalidatePath(PATH);
  const r = data as { pairing_code: string };
  return { ok: true, data: { pairingCode: r.pairing_code } };
}

export async function toggleDevice(id: string, active: boolean): Promise<State> {
  const ctx = await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("devices").update({ active }).eq("id", id).eq("company_id", ctx.company.id);
  if (error) return fromDb(error);
  revalidatePath(PATH);
  return { ok: true, message: active ? "Kiosco activado" : "Kiosco desactivado: ya no puede ponchar" };
}

export async function deleteDevice(id: string): Promise<State> {
  const ctx = await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("devices").delete().eq("id", id).eq("company_id", ctx.company.id);
  if (error) return fromDb(error);
  revalidatePath(PATH);
  return { ok: true, message: "Kiosco eliminado" };
}
