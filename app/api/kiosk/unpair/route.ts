import { cookies } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { getKioskDevice } from "@/lib/kiosk/session";
import { KIOSK_COOKIE } from "@/lib/kiosk/token";
import { jsonError } from "@/lib/kiosk/punch";
import { unpairSchema } from "@/lib/validators/kiosk";

/** Sale del modo kiosco en este navegador. Requiere el PIN del dispositivo. */
export async function POST(request: Request) {
  const device = await getKioskDevice();
  const store = await cookies();
  if (!device) {
    store.delete(KIOSK_COOKIE);
    return Response.json({ status: "ok" });
  }
  const parsed = unpairSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("PIN inválido");
  const admin = createAdminClient();
  const { data } = await admin.rpc("kiosk_check_pin", { p_device_id: device.id, p_pin: parsed.data.pin });
  if (data !== true) return jsonError("PIN incorrecto", 401);
  await admin.rpc("kiosk_unpair", { p_device_id: device.id });
  store.delete(KIOSK_COOKIE);
  return Response.json({ status: "ok" });
}
