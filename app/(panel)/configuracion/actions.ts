"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { recomputeAttendance } from "@/lib/attendance/recompute";
import { addDays } from "@/lib/engine/time";
import { todayInTz } from "@/lib/format";
import { fromDb, fromZod, formToObject, type ActionState } from "@/lib/actions";
import { branchSchema, catalogItemSchema, companySettingsSchema, memberSchema } from "@/lib/validators";

type State = ActionState<unknown>;

export async function updateCompany(_prev: State, fd: FormData): Promise<State> {
  const ctx = await requireAdmin();
  const parsed = companySettingsSchema.safeParse(formToObject(fd));
  if (!parsed.success) return fromZod(parsed.error);
  const supabase = await createClient();
  const { data: before } = await supabase.from("companies").select("punch_lunch").eq("id", ctx.company.id).single();
  const { error } = await supabase
    .from("companies")
    .update({
      name: parsed.data.name,
      rnc: parsed.data.rnc,
      pay_frequency: parsed.data.payFrequency,
      face_match_threshold: parsed.data.faceMatchThreshold,
      require_blink: parsed.data.requireBlink,
      punch_lunch: parsed.data.punchLunch,
    })
    .eq("id", ctx.company.id);
  if (error) return fromDb(error);
  if (before && before.punch_lunch !== parsed.data.punchLunch) {
    // Cambian los avisos de "no ponchó el almuerzo" (no las horas)
    const today = todayInTz();
    try {
      await recomputeAttendance({ companyId: ctx.company.id, from: addDays(today, -14), to: today });
    } catch (e) {
      console.error(e);
    }
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Empresa actualizada" };
}

export async function saveBranch(_prev: State, fd: FormData): Promise<State> {
  const ctx = await requireAdmin();
  const parsed = branchSchema.safeParse(formToObject(fd));
  if (!parsed.success) return fromZod(parsed.error);
  const { id, ...rest } = parsed.data;
  const supabase = await createClient();
  const row = { name: rest.name, address: rest.address, phone: rest.phone, active: rest.active };
  const { error } = id
    ? await supabase.from("branches").update(row).eq("id", id).eq("company_id", ctx.company.id)
    : await supabase.from("branches").insert({ ...row, company_id: ctx.company.id });
  if (error) return fromDb(error);
  revalidatePath("/configuracion/sucursales");
  return { ok: true, message: id ? "Sucursal actualizada" : "Sucursal creada" };
}

const catalogKind = z.enum(["departments", "positions"]);

export async function saveCatalogItem(kind: "departments" | "positions", _prev: State, fd: FormData): Promise<State> {
  const ctx = await requireAdmin();
  const table = catalogKind.parse(kind);
  const parsed = catalogItemSchema.safeParse(formToObject(fd));
  if (!parsed.success) return fromZod(parsed.error);
  const supabase = await createClient();
  const { id, name } = parsed.data;
  const { error } = id
    ? await supabase.from(table).update({ name }).eq("id", id).eq("company_id", ctx.company.id)
    : await supabase.from(table).insert({ name, company_id: ctx.company.id });
  if (error) return fromDb(error);
  revalidatePath("/configuracion/catalogos");
  return { ok: true, message: "Guardado" };
}

export async function toggleCatalogItem(kind: "departments" | "positions", id: string, active: boolean) {
  const ctx = await requireAdmin();
  const supabase = await createClient();
  await supabase.from(catalogKind.parse(kind)).update({ active }).eq("id", z.string().uuid().parse(id)).eq("company_id", ctx.company.id);
  revalidatePath("/configuracion/catalogos");
}

/**
 * Da acceso a una persona: si no tiene cuenta, se crea (con contraseña temporal
 * o enviándole una invitación por correo) y luego se le asigna el rol.
 */
export async function addMember(_prev: State, fd: FormData): Promise<State> {
  const ctx = await requireAdmin();
  const parsed = memberSchema.safeParse(formToObject(fd));
  if (!parsed.success) return fromZod(parsed.error);
  const { email, fullName, role, branchId, employeeId, password } = parsed.data;

  const admin = createAdminClient();
  const supabase = await createClient();

  // Validar que sucursal/empleado son de esta empresa (con la sesión del admin → RLS)
  if (branchId) {
    const { data } = await supabase.from("branches").select("id").eq("id", branchId).eq("company_id", ctx.company.id).maybeSingle();
    if (!data) return { ok: false, error: "Sucursal inválida" };
  }
  if (employeeId) {
    const { data } = await supabase.from("employees").select("id, user_id").eq("id", employeeId).eq("company_id", ctx.company.id).maybeSingle();
    if (!data) return { ok: false, error: "Empleado inválido" };
    if (data.user_id) return { ok: false, error: "Ese empleado ya tiene un usuario vinculado." };
  }

  const { data: existingId } = await admin.rpc("user_id_by_email", { p_email: email });
  let userId = existingId as string | null;
  let invited = false;

  if (!userId) {
    if (password) {
      const { data, error } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName },
      });
      if (error) return { ok: false, error: `No se pudo crear el usuario: ${error.message}` };
      userId = data.user.id;
    } else {
      const origin = (await headers()).get("origin") ?? process.env.NEXT_PUBLIC_SITE_URL ?? "";
      const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
        data: { full_name: fullName },
        redirectTo: `${origin}/auth/confirm?next=/cuenta/contrasena`,
      });
      if (error) return { ok: false, error: `No se pudo enviar la invitación: ${error.message}` };
      userId = data.user.id;
      invited = true;
    }
  }

  const { error } = await supabase.from("memberships").insert({
    user_id: userId!,
    company_id: ctx.company.id,
    role,
    branch_id: role === "supervisor" ? branchId : null,
    created_by: ctx.user.id,
  });
  if (error) return fromDb(error);

  if (role === "employee" && employeeId) {
    const { error: linkError } = await supabase.from("employees").update({ user_id: userId }).eq("id", employeeId);
    if (linkError) return fromDb(linkError);
  }

  revalidatePath("/configuracion/usuarios");
  return { ok: true, message: invited ? `Invitación enviada a ${email}` : `Acceso otorgado a ${email}` };
}

export async function removeMember(membershipId: string): Promise<State> {
  const ctx = await requireAdmin();
  const supabase = await createClient();
  const { data: m } = await supabase
    .from("memberships")
    .select("id, user_id, role")
    .eq("id", z.string().uuid().parse(membershipId))
    .eq("company_id", ctx.company.id)
    .maybeSingle();
  if (!m) return { ok: false, error: "No encontrado" };
  if (m.user_id === ctx.user.id) return { ok: false, error: "No puedes quitarte tu propio acceso." };
  const { error } = await supabase.from("memberships").delete().eq("id", m.id);
  if (error) return fromDb(error);
  if (m.role === "employee") {
    await supabase.from("employees").update({ user_id: null }).eq("company_id", ctx.company.id).eq("user_id", m.user_id);
  }
  revalidatePath("/configuracion/usuarios");
  return { ok: true, message: "Acceso retirado" };
}
