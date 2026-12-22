import { cookies } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { createKioskToken, KIOSK_COOKIE, KIOSK_COOKIE_MAX_AGE } from "@/lib/kiosk/token";
import { jsonError } from "@/lib/kiosk/punch";
import { pairSchema } from "@/lib/validators/kiosk";

/** Vincula este navegador como kiosco (código + PIN del dispositivo, creados en el panel). */
export async function POST(request: Request) {
  const parsed = pairSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Datos inválidos");

  const admin = createAdminClient();
  const { data, error } = await admin.rpc("kiosk_pair", {
    p_code: parsed.data.code,
    p_pin: parsed.data.pin,
    p_user_agent: request.headers.get("user-agent") ?? undefined,
  });
  if (error) return jsonError("No se pudo vincular. Intenta de nuevo.", 500);
  const r = data as { ok: boolean; error?: string; device_id?: string; token_version?: number };
  if (!r.ok || !r.device_id) return jsonError(r.error ?? "No se pudo vincular", 401);

  const store = await cookies();
  store.set(KIOSK_COOKIE, createKioskToken(r.device_id, r.token_version ?? 1), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: KIOSK_COOKIE_MAX_AGE,
  });
  return Response.json({ status: "ok" });
}
