import { after } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { recomputeForPunch } from "@/lib/attendance/recompute";
import { getKioskDevice } from "@/lib/kiosk/session";
import { jsonError } from "@/lib/kiosk/punch";
import { changeTypeSchema } from "@/lib/validators/kiosk";

/** Corrige el tipo sugerido (entrada/almuerzo/salida) justo después de ponchar. */
export async function POST(request: Request) {
  const device = await getKioskDevice();
  if (!device) return jsonError("Este kiosco no está vinculado", 401);
  const parsed = changeTypeSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("Solicitud inválida");
  const { data, error } = await createAdminClient().rpc("kiosk_change_punch_type", {
    p_device_id: device.id,
    p_punch_id: parsed.data.punchId,
    p_type: parsed.data.type,
  });
  if (error) return jsonError("No se pudo cambiar", 500);
  const r = data as { ok: boolean; error?: string };
  if (r.ok) after(() => recomputeForPunch(parsed.data.punchId));
  return r.ok ? Response.json({ status: "ok" }) : jsonError(r.error ?? "No se pudo cambiar");
}
