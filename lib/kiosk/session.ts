import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { KIOSK_COOKIE, verifyKioskToken } from "./token";

export type KioskDevice = {
  id: string;
  name: string;
  companyId: string;
  companyName: string;
  branchId: string;
  branchName: string;
  threshold: number;
  minMargin: number;
  timezone: string;
  requireBlink: boolean;
  punchLunch: boolean;
};

type DeviceRow = {
  id: string;
  name: string;
  active: boolean;
  token_version: number;
  company_id: string;
  company_name: string;
  branch_id: string;
  branch_name: string;
  threshold: number;
  min_margin: number;
  timezone: string;
  require_blink: boolean;
  punch_lunch: boolean;
};

/** Dispositivo kiosco de la solicitud actual (por su cookie firmada), o null. */
export const getKioskDevice = cache(async (): Promise<KioskDevice | null> => {
  const store = await cookies();
  const parsed = verifyKioskToken(store.get(KIOSK_COOKIE)?.value);
  if (!parsed) return null;
  const admin = createAdminClient();
  const { data } = await admin.rpc("kiosk_device", { p_device_id: parsed.deviceId });
  const row = data as DeviceRow | null;
  if (!row || !row.active || row.token_version !== parsed.tokenVersion) return null;
  return {
    id: row.id,
    name: row.name,
    companyId: row.company_id,
    companyName: row.company_name,
    branchId: row.branch_id,
    branchName: row.branch_name,
    threshold: row.threshold,
    minMargin: row.min_margin,
    timezone: row.timezone,
    requireBlink: row.require_blink,
    punchLunch: row.punch_lunch,
  };
});
