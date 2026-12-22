import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Token del dispositivo kiosco: `{deviceId}.{tokenVersion}.{issuedAt}.{firma}`.
 * Firmado con HMAC-SHA256 (KIOSK_TOKEN_SECRET). Se guarda en una cookie httpOnly.
 * Al reiniciar la vinculación en el panel sube `token_version` y el token viejo deja de valer.
 */
export const KIOSK_COOKIE = "ponch_kiosk";
export const KIOSK_COOKIE_MAX_AGE = 60 * 60 * 24 * 400; // ~13 meses (máximo de los navegadores)

function secret(): Buffer {
  const raw = process.env.KIOSK_TOKEN_SECRET;
  if (!raw) throw new Error("Falta KIOSK_TOKEN_SECRET");
  const key = Buffer.from(raw, "base64");
  if (key.length < 32) throw new Error("KIOSK_TOKEN_SECRET debe tener al menos 32 bytes en base64");
  return key;
}

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

export function createKioskToken(deviceId: string, tokenVersion: number, now = Date.now()): string {
  const payload = `${deviceId}.${tokenVersion}.${Math.floor(now / 1000)}`;
  return `${payload}.${sign(payload)}`;
}

export function verifyKioskToken(token: string | undefined | null): { deviceId: string; tokenVersion: number } | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 4) return null;
  const [deviceId, version, issued, sig] = parts;
  if (!/^[0-9a-f-]{36}$/i.test(deviceId) || !/^\d+$/.test(version) || !/^\d+$/.test(issued)) return null;
  const expected = Buffer.from(sign(`${deviceId}.${version}.${issued}`));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  return { deviceId, tokenVersion: Number(version) };
}
