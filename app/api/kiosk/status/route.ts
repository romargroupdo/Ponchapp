import { createAdminClient } from "@/lib/supabase/admin";
import { getKioskDevice } from "@/lib/kiosk/session";

/**
 * Latido del kiosco: confirma que sigue vinculado y devuelve la hora del servidor
 * (el kiosco la usa para mostrar la hora oficial y para fechar ponches sin conexión).
 */
export async function GET(request: Request) {
  const device = await getKioskDevice();
  if (!device) return Response.json({ status: "unpaired" }, { status: 401 });
  const offset = Number(new URL(request.url).searchParams.get("offset"));
  if (Number.isFinite(offset) && Math.abs(offset) < 86_400_000) {
    await createAdminClient().rpc("kiosk_heartbeat", { p_device_id: device.id, p_clock_offset_ms: Math.round(offset) });
  }
  return Response.json(
    {
      status: "ok",
      serverTime: new Date().toISOString(),
      device: { name: device.name, companyName: device.companyName, branchName: device.branchName, timezone: device.timezone },
      options: { requireBlink: device.requireBlink, punchLunch: device.punchLunch },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
