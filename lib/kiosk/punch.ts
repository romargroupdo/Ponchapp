import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { sniffImage } from "./match";
import type { KioskDevice } from "./session";

type Admin = ReturnType<typeof createAdminClient>;

export type PunchEmployee = { id: string; first_name: string; last_name: string; code: string; photo_path: string | null };
export type RegisterResult =
  | { status: "ok"; punch_id: string; type: string; punched_at: string; needs_review?: boolean; replayed?: boolean; employee: PunchEmployee }
  | { status: "duplicate"; last_type: string; last_at: string; employee: PunchEmployee }
  | { status: "error"; error: string };

/** Respuesta pública del kiosco: sin datos sensibles; la foto como URL firmada de corta duración. */
export async function toKioskResponse(admin: Admin, r: RegisterResult) {
  if (r.status === "error") return { status: "error" as const, error: r.error };
  let photoUrl: string | null = null;
  if (r.employee.photo_path) {
    const { data } = await admin.storage.from("employee-photos").createSignedUrl(r.employee.photo_path, 120);
    photoUrl = data?.signedUrl ?? null;
  }
  const employee = { firstName: r.employee.first_name, lastName: r.employee.last_name, code: r.employee.code, photoUrl };
  if (r.status === "duplicate") {
    return { status: "duplicate" as const, employee, lastType: r.last_type, lastAt: r.last_at };
  }
  return {
    status: "ok" as const,
    employee,
    punch: { id: r.punch_id, type: r.type, punchedAt: r.punched_at, needsReview: !!r.needs_review },
    replayed: !!r.replayed,
  };
}

/** Sube la miniatura de evidencia (WebP/JPEG ≤ 200 KB) y la asocia al ponche. Nunca falla el ponche. */
export async function saveEvidence(admin: Admin, device: KioskDevice, punchId: string, punchedAt: string, dataUrl?: string) {
  if (!dataUrl) return;
  try {
    const m = /^data:image\/(webp|jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (!m) return;
    const bytes = Buffer.from(m[2], "base64");
    if (bytes.length > 200 * 1024) return;
    const mime = sniffImage(bytes);
    if (!mime) return;
    const month = punchedAt.slice(0, 7);
    const ext = mime === "image/webp" ? "webp" : "jpg";
    const path = `${device.companyId}/${device.branchId}/${month}/${punchId}.${ext}`;
    const { error } = await admin.storage.from("punch-evidence").upload(path, bytes, { contentType: mime, upsert: false });
    if (error) return;
    await admin.rpc("kiosk_set_evidence", { p_device_id: device.id, p_punch_id: punchId, p_path: path });
  } catch {
    // La evidencia es complementaria: si falla, el ponche ya quedó registrado.
  }
}

export function jsonError(error: string, status = 400) {
  return Response.json({ status: "error", error }, { status });
}
