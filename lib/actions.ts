import type { PostgrestError } from "@supabase/supabase-js";
import type { ZodError } from "zod";

/** Estado estándar que devuelven las Server Actions a los formularios. */
export type ActionState<T = undefined> =
  | { ok: true; message?: string; data?: T }
  | { ok: false; error: string; fieldErrors?: Record<string, string[] | undefined> }
  | null;

export function fromZod(error: ZodError): ActionState<never> {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_";
    (fieldErrors[key] ??= []).push(issue.message);
  }
  return { ok: false, error: "Revisa los campos marcados.", fieldErrors };
}

/** Traduce errores de Postgres/PostgREST a mensajes en español. */
export function fromDb(error: PostgrestError | { message: string; code?: string } | null): ActionState<never> {
  if (!error) return { ok: false, error: "Error desconocido" };
  const code = "code" in error ? error.code : undefined;
  const msg = error.message ?? "";
  if (code === "23505") {
    if (msg.includes("cedula")) return { ok: false, error: "Ya existe un empleado con esa cédula en la empresa." };
    if (msg.includes("code")) return { ok: false, error: "Ya existe un empleado con ese código." };
    if (msg.includes("memberships")) return { ok: false, error: "Ese usuario ya tiene ese rol." };
    return { ok: false, error: "Ya existe un registro con esos datos." };
  }
  if (code === "42501" || msg.includes("row-level security")) {
    return { ok: false, error: "No tienes permiso para realizar esta acción." };
  }
  if (code === "23503") return { ok: false, error: "No se puede completar: hay datos relacionados." };
  // Excepciones propias (RAISE EXCEPTION) ya vienen en español
  if (code === "P0001") return { ok: false, error: msg };
  console.error("[db]", error);
  return { ok: false, error: "Ocurrió un error al guardar. Intenta de nuevo." };
}

/** FormData → objeto plano (strings vacíos a undefined). */
export function formToObject(fd: FormData): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  for (const [k, v] of fd.entries()) {
    if (typeof v === "string") out[k] = v.trim() === "" ? undefined : v.trim();
  }
  return out;
}
