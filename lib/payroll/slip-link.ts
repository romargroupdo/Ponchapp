import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Enlace para compartir un volante sin iniciar sesión: `/volante/{itemId}.{vence}.{firma}`.
 * Firmado con HMAC-SHA256 (PAYSLIP_LINK_SECRET) y válido 72 horas. El volante se genera al vuelo.
 */
export const SLIP_LINK_HOURS = 72;

function secret(): Buffer {
  const raw = process.env.PAYSLIP_LINK_SECRET;
  if (!raw) throw new Error("Falta PAYSLIP_LINK_SECRET");
  const key = Buffer.from(raw, "base64");
  if (key.length < 32) throw new Error("PAYSLIP_LINK_SECRET debe tener al menos 32 bytes en base64");
  return key;
}

const sign = (payload: string) => createHmac("sha256", secret()).update(`payslip:${payload}`).digest("base64url");

export function createSlipToken(itemId: string, now = Date.now()): string {
  const payload = `${itemId}.${Math.floor(now / 1000) + SLIP_LINK_HOURS * 3600}`;
  return `${payload}.${sign(payload)}`;
}

export function verifySlipToken(token: string, now = Date.now()): string | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [itemId, exp, sig] = parts;
  if (!/^[0-9a-f-]{36}$/i.test(itemId) || !/^\d{9,11}$/.test(exp)) return null;
  const expected = Buffer.from(sign(`${itemId}.${exp}`));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  if (Number(exp) * 1000 < now) return null;
  return itemId;
}
