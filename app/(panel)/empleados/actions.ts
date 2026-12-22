"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { z } from "zod";
import { requireAdmin, requireStaff } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { encryptBankAccount } from "@/lib/crypto/bank-account";
import { fromDb, fromZod, formToObject, type ActionState } from "@/lib/actions";
import { compensationSchema, employeeSchema, enrollSchema, pinSchema } from "@/lib/validators";

type State = ActionState<unknown>;
const uuid = z.string().uuid();

export async function saveEmployee(_prev: State, fd: FormData): Promise<State> {
  const ctx = await requireStaff();
  const parsed = employeeSchema.safeParse(formToObject(fd));
  if (!parsed.success) return fromZod(parsed.error);
  const v = parsed.data;
  if (ctx.branchIds && !ctx.branchIds.includes(v.branchId)) {
    return { ok: false, error: "Solo puedes registrar empleados en tu sucursal." };
  }

  const row = {
    code: v.code,
    first_name: v.firstName,
    last_name: v.lastName,
    cedula: v.cedula,
    phone: v.phone,
    email: v.email,
    branch_id: v.branchId,
    department_id: v.departmentId,
    position_id: v.positionId,
    hire_date: v.hireDate,
    status: v.status,
  };
  const supabase = await createClient();

  if (v.id) {
    const { error } = await supabase.from("employees").update(row).eq("id", v.id).eq("company_id", ctx.company.id);
    if (error) return fromDb(error);
    revalidatePath(`/empleados/${v.id}`);
    revalidatePath("/empleados");
    return { ok: true, message: "Empleado actualizado" };
  }

  const { data, error } = await supabase
    .from("employees")
    .insert({ ...row, company_id: ctx.company.id, created_by: ctx.user.id })
    .select("id")
    .single();
  if (error) return fromDb(error);

  // Fila de compensación por defecto (solo el admin puede crearla/verla)
  if (ctx.role === "admin") {
    await supabase.from("employee_compensation").insert({ employee_id: data.id, company_id: ctx.company.id });
  }
  revalidatePath("/empleados");
  redirect(`/empleados/${data.id}?nuevo=1`);
}

export async function saveCompensation(employeeId: string, _prev: State, fd: FormData): Promise<State> {
  const ctx = await requireAdmin();
  const id = uuid.parse(employeeId);
  const parsed = compensationSchema.safeParse(formToObject(fd));
  if (!parsed.success) return fromZod(parsed.error);
  const v = parsed.data;

  const row: {
    employee_id: string;
    company_id: string;
    pay_type: typeof v.payType;
    hourly_rate: number;
    bank_id: number | null;
    bank_account_type: typeof v.bankAccountType;
    updated_by: string;
    bank_account_enc?: string;
    bank_account_last4?: string;
    bank_key_version?: number;
  } = {
    employee_id: id,
    company_id: ctx.company.id,
    pay_type: v.payType,
    hourly_rate: v.hourlyRate,
    bank_id: v.bankId,
    bank_account_type: v.bankAccountType,
    updated_by: ctx.user.id,
  };
  if (v.bankAccount) {
    const enc = encryptBankAccount(v.bankAccount);
    row.bank_account_enc = enc.enc;
    row.bank_account_last4 = enc.last4;
    row.bank_key_version = enc.version;
  }

  const supabase = await createClient();
  const { error } = await supabase.from("employee_compensation").upsert(row, { onConflict: "employee_id" });
  if (error) return fromDb(error);
  revalidatePath(`/empleados/${id}`);
  return { ok: true, message: "Pago y banco actualizados" };
}

export async function setKioskPin(employeeId: string, _prev: State, fd: FormData): Promise<State> {
  await requireStaff();
  const parsed = pinSchema.safeParse(formToObject(fd));
  if (!parsed.success) return fromZod(parsed.error);
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_employee_pin", { p_employee_id: uuid.parse(employeeId), p_pin: parsed.data.pin });
  if (error) return fromDb(error);
  revalidatePath(`/empleados/${employeeId}`);
  return { ok: true, message: "PIN de kiosco actualizado" };
}

const MAX_PHOTO_BYTES = 2 * 1024 * 1024;

export async function uploadPhoto(employeeId: string, fd: FormData): Promise<State> {
  const ctx = await requireStaff();
  const id = uuid.parse(employeeId);
  const file = fd.get("photo");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Selecciona una imagen" };
  if (file.size > MAX_PHOTO_BYTES) return { ok: false, error: "La imagen debe pesar menos de 2 MB" };
  if (!["image/webp", "image/jpeg", "image/png"].includes(file.type)) return { ok: false, error: "Formato no permitido" };

  const supabase = await createClient();
  const path = `${ctx.company.id}/${id}.webp`;
  const { error: upErr } = await supabase.storage
    .from("employee-photos")
    .upload(path, file, { upsert: true, contentType: file.type, cacheControl: "60" });
  if (upErr) return { ok: false, error: "No se pudo subir la foto (¿tienes permiso sobre este empleado?)" };
  const { error } = await supabase.from("employees").update({ photo_path: path }).eq("id", id);
  if (error) return fromDb(error);
  revalidatePath(`/empleados/${id}`);
  revalidatePath("/empleados");
  return { ok: true, message: "Foto actualizada" };
}

// ---------------------------------------------------------------------------
// Biometría
// ---------------------------------------------------------------------------

export async function acceptConsent(employeeId: string, consentTextId: string): Promise<State> {
  const ctx = await requireStaff();
  const supabase = await createClient();
  const { data: text } = await supabase.from("consent_texts").select("id, body").eq("id", uuid.parse(consentTextId)).single();
  if (!text) return { ok: false, error: "Texto de consentimiento no encontrado" };
  const ua = (await headers()).get("user-agent")?.slice(0, 250) ?? null;
  const { error } = await supabase.from("biometric_consents").insert({
    employee_id: uuid.parse(employeeId),
    company_id: ctx.company.id,
    consent_text_id: text.id,
    consent_text_sha256: createHash("sha256").update(text.body).digest("hex"),
    recorded_by: ctx.user.id,
    device_info: ua,
  });
  if (error) return fromDb(error);
  return { ok: true };
}

export type EnrollResult =
  | { ok: true; samples: number }
  | { ok: false; error: string; duplicate?: { employeeId: string; name: string; similarity: number } };

export async function enrollFace(input: unknown): Promise<EnrollResult> {
  const ctx = await requireStaff();
  const parsed = enrollSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  const { employeeId, samples, modelVersion } = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("enroll_face", {
    p_employee_id: employeeId,
    p_samples: samples,
    p_model_version: modelVersion,
  });
  if (error) {
    const res = fromDb(error);
    return { ok: false, error: res && !res.ok ? res.error : "Error" };
  }
  const result = data as { ok: boolean; samples?: number; duplicate_employee_id?: string; similarity?: number };
  if (!result.ok && result.duplicate_employee_id) {
    const { data: other } = await supabase
      .from("employees")
      .select("first_name, last_name, code")
      .eq("id", result.duplicate_employee_id)
      .eq("company_id", ctx.company.id)
      .maybeSingle();
    return {
      ok: false,
      error: "Este rostro ya está registrado para otro empleado.",
      duplicate: {
        employeeId: result.duplicate_employee_id,
        name: other ? `${other.code} · ${other.first_name} ${other.last_name}` : "otro empleado (de otra sucursal)",
        similarity: result.similarity ?? 0,
      },
    };
  }
  revalidatePath(`/empleados/${employeeId}`);
  revalidatePath("/empleados");
  return { ok: true, samples: result.samples ?? samples.length };
}

export async function deleteBiometrics(employeeId: string, _prev: State, fd: FormData): Promise<State> {
  await requireStaff();
  const reason = String(fd.get("reason") ?? "").trim();
  if (reason.length < 3) return { ok: false, error: "Indica el motivo", fieldErrors: { reason: ["Indica el motivo"] } };
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_biometrics", { p_employee_id: uuid.parse(employeeId), p_reason: reason });
  if (error) return fromDb(error);
  revalidatePath(`/empleados/${employeeId}`);
  revalidatePath("/empleados");
  return { ok: true, message: "Datos biométricos eliminados" };
}
