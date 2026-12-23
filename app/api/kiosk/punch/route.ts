import { after } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { recomputeForPunch } from "@/lib/attendance/recompute";
import { getKioskDevice } from "@/lib/kiosk/session";
import { decideMatch, isValidEmbedding } from "@/lib/kiosk/match";
import { jsonError, saveEvidence, toKioskResponse, type RegisterResult } from "@/lib/kiosk/punch";
import { facePunchSchema } from "@/lib/validators/kiosk";

const MAX_OFFLINE_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Ponche por reconocimiento facial.
 * El navegador solo envía el descriptor (vector) y el resultado de la prueba de vida:
 * la comparación contra los rostros enrolados ocurre AQUÍ, en el servidor, con el umbral
 * de la empresa/dispositivo. La hora del ponche es la del servidor.
 */
export async function POST(request: Request) {
  const device = await getKioskDevice();
  if (!device) return jsonError("Este kiosco no está vinculado", 401);

  const parsed = facePunchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || !isValidEmbedding(parsed.data.embedding)) return jsonError("Solicitud inválida");
  const input = parsed.data;

  let capturedAt: string | null = null;
  if (input.offline) {
    const t = Date.parse(input.offline.capturedAt);
    if (Date.now() - t > MAX_OFFLINE_AGE_MS) {
      return Response.json({ status: "expired", error: "Ponche sin conexión demasiado antiguo" });
    }
    capturedAt = new Date(Math.min(t, Date.now())).toISOString();
  }

  const admin = createAdminClient();
  const { data: rows, error: idError } = await admin.rpc("kiosk_identify", {
    p_company_id: device.companyId,
    p_embedding: JSON.stringify(input.embedding),
  });
  if (idError) return jsonError("No se pudo verificar el rostro. Intenta de nuevo.", 500);
  const row = rows?.[0];
  const decision = decideMatch(
    row ? { employeeId: row.employee_id, similarity: row.similarity, secondSimilarity: row.second_similarity } : null,
    device.threshold,
    device.minMargin,
  );
  if (decision.kind !== "match") return Response.json({ status: decision.kind });

  // El kiosco tarda hasta un minuto en enterarse de que se encendió la opción: no se rechaza, se revisa
  const missingBlink = device.requireBlink && input.liveness.method === "passive";
  const { data, error } = await admin.rpc("register_punch", {
    p_device_id: device.id,
    p_employee_id: decision.employeeId,
    p_source: input.offline ? "offline_sync" : "face",
    p_similarity: decision.similarity,
    p_liveness_method: input.liveness.method,
    p_liveness_score: input.liveness.score,
    p_client_uuid: input.clientUuid,
    p_captured_at: capturedAt ?? undefined,
    ...(missingBlink && { p_needs_review: true, p_review_note: "Ponche sin parpadeo" }),
  });
  if (error) return jsonError("No se pudo registrar el ponche. Intenta de nuevo.", 500);
  const result = data as RegisterResult;
  if (result.status === "ok" && !result.replayed) {
    const punchId = result.punch_id;
    const punchedAt = result.punched_at;
    // Nada de esto hace falta para contestar: la persona ve su resultado de inmediato
    after(() => Promise.all([recomputeForPunch(punchId), saveEvidence(admin, device, punchId, punchedAt, input.evidence)]));
  }
  return Response.json(await toKioskResponse(admin, result));
}
