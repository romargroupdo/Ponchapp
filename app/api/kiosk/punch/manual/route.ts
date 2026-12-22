import { after } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { recomputeForPunch } from "@/lib/attendance/recompute";
import { getKioskDevice } from "@/lib/kiosk/session";
import { jsonError, saveEvidence, toKioskResponse, type RegisterResult } from "@/lib/kiosk/punch";
import { manualPunchSchema } from "@/lib/validators/kiosk";

/** Ponche alterno con cédula + PIN (cuando el rostro no es reconocido). Queda para revisión. */
export async function POST(request: Request) {
  const device = await getKioskDevice();
  if (!device) return jsonError("Este kiosco no está vinculado", 401);

  const parsed = manualPunchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Datos inválidos");

  const admin = createAdminClient();
  const { data: check } = await admin.rpc("kiosk_verify_employee_pin", {
    p_company_id: device.companyId,
    p_cedula: parsed.data.cedula,
    p_pin: parsed.data.pin,
  });
  const verified = check as { ok: boolean; error?: string; employee_id?: string } | null;
  if (!verified?.ok || !verified.employee_id) return jsonError(verified?.error ?? "Cédula o PIN incorrectos", 401);

  const { data, error } = await admin.rpc("register_punch", {
    p_device_id: device.id,
    p_employee_id: verified.employee_id,
    p_source: "manual_pin",
    p_client_uuid: parsed.data.clientUuid,
  });
  if (error) return jsonError("No se pudo registrar el ponche. Intenta de nuevo.", 500);
  const result = data as RegisterResult;
  if (result.status === "ok" && !result.replayed) {
    const punchId = result.punch_id;
    const punchedAt = result.punched_at;
    after(() => Promise.all([recomputeForPunch(punchId), saveEvidence(admin, device, punchId, punchedAt, parsed.data.evidence)]));
  }
  return Response.json(await toKioskResponse(admin, result));
}
