"use server";

import { redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { TEMP_SESSION_COOKIE } from "@/lib/supabase/remember";
import { fromDb, fromZod, formToObject, type ActionState } from "@/lib/actions";
import { onboardingSchema } from "@/lib/validators";

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Correo inválido"),
  password: z.string().min(1, "Escribe tu contraseña"),
  next: z.string().optional(),
  remember: z.string().optional(),
});

export async function signIn(_prev: ActionState<unknown>, fd: FormData): Promise<ActionState<unknown>> {
  const parsed = loginSchema.safeParse(formToObject(fd));
  if (!parsed.success) return fromZod(parsed.error);
  // Antes de entrar: las cookies de la sesión se escriben según esta marca
  const cookieStore = await cookies();
  if (parsed.data.remember) cookieStore.delete(TEMP_SESSION_COOKIE);
  else cookieStore.set(TEMP_SESSION_COOKIE, "1", { path: "/", sameSite: "lax", secure: process.env.NODE_ENV === "production" });
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });
  if (error) return { ok: false, error: "Correo o contraseña incorrectos." };
  const next = parsed.data.next?.startsWith("/") && !parsed.data.next.startsWith("//") ? parsed.data.next : "/";
  redirect(next);
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function requestPasswordReset(_prev: ActionState<unknown>, fd: FormData): Promise<ActionState<unknown>> {
  const parsed = z.object({ email: z.string().trim().toLowerCase().email("Correo inválido") }).safeParse(formToObject(fd));
  if (!parsed.success) return fromZod(parsed.error);
  const supabase = await createClient();
  const origin = (await headers()).get("origin") ?? process.env.NEXT_PUBLIC_SITE_URL ?? "";
  await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${origin}/auth/confirm?next=/cuenta/contrasena`,
  });
  // Misma respuesta exista o no la cuenta (no revelar qué correos están registrados)
  return { ok: true, message: "Si el correo está registrado, recibirás un enlace para cambiar tu contraseña." };
}

export async function updatePassword(_prev: ActionState<unknown>, fd: FormData): Promise<ActionState<unknown>> {
  const parsed = z
    .object({
      password: z.string().min(10, "Mínimo 10 caracteres"),
      confirm: z.string(),
    })
    .refine((v) => v.password === v.confirm, { message: "Las contraseñas no coinciden", path: ["confirm"] })
    .safeParse(formToObject(fd));
  if (!parsed.success) return fromZod(parsed.error);
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { ok: false, error: "No se pudo cambiar la contraseña. Pide un enlace nuevo." };
  redirect("/");
}

export async function createCompany(_prev: ActionState<unknown>, fd: FormData): Promise<ActionState<unknown>> {
  const parsed = onboardingSchema.safeParse(formToObject(fd));
  if (!parsed.success) return fromZod(parsed.error);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_company", {
    p_name: parsed.data.name,
    p_rnc: parsed.data.rnc ?? undefined,
    p_branch_name: parsed.data.branchName,
  });
  if (error) return fromDb(error);
  const { cookies } = await import("next/headers");
  (await cookies()).set("ponch_company", data as string, { path: "/", httpOnly: true, sameSite: "lax", maxAge: 60 * 60 * 24 * 365 });
  redirect("/");
}
