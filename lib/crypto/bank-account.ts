import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * Cifrado de números de cuenta bancaria con AES-256-GCM.
 *
 * Formato guardado:  v{version}:{iv_b64}:{tag_b64}:{ciphertext_b64}
 *
 * Llaves: BANK_ENCRYPTION_KEY (actual) en base64, 32 bytes.
 * Rotación: define BANK_ENCRYPTION_KEY_VERSION=2 con la llave nueva y conserva
 * la anterior como BANK_ENCRYPTION_KEY_V1 para poder descifrar datos viejos.
 */

function keyFor(version: number): Buffer {
  const current = Number(process.env.BANK_ENCRYPTION_KEY_VERSION ?? "1");
  const raw = version === current ? process.env.BANK_ENCRYPTION_KEY : process.env[`BANK_ENCRYPTION_KEY_V${version}`];
  if (!raw) throw new Error(`No hay llave de cifrado bancario para la versión ${version}`);
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) throw new Error("BANK_ENCRYPTION_KEY debe ser de 32 bytes en base64");
  return key;
}

export function currentKeyVersion(): number {
  return Number(process.env.BANK_ENCRYPTION_KEY_VERSION ?? "1");
}

export function encryptBankAccount(plain: string): { enc: string; last4: string; version: number } {
  const digits = plain.replace(/[\s-]/g, "");
  if (!/^[0-9]{4,30}$/.test(digits)) throw new Error("Número de cuenta inválido");
  const version = currentKeyVersion();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFor(version), iv);
  const ct = Buffer.concat([cipher.update(digits, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    enc: `v${version}:${iv.toString("base64")}:${tag.toString("base64")}:${ct.toString("base64")}`,
    last4: digits.slice(-4),
    version,
  };
}

export function decryptBankAccount(enc: string): string {
  const [v, ivB64, tagB64, ctB64] = enc.split(":");
  const version = Number(v?.replace(/^v/, ""));
  if (!version || !ivB64 || !tagB64 || !ctB64) throw new Error("Formato de cuenta cifrada inválido");
  const decipher = createDecipheriv("aes-256-gcm", keyFor(version), Buffer.from(ivB64, "base64"));
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(ctB64, "base64")), decipher.final()]).toString("utf8");
}

export function maskAccount(last4: string | null | undefined): string {
  return last4 ? `•••• ${last4}` : "—";
}
