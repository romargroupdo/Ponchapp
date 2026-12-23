import { z } from "zod";

export const PUNCH_TYPES = ["in", "lunch_out", "lunch_in", "out"] as const;

export const pairSchema = z.object({
  code: z.string({ error: "Escribe el código" }).trim().toUpperCase().regex(/^[A-Z2-9]{8}$/, "El código tiene 8 caracteres"),
  pin: z.string({ error: "Escribe el PIN" }).regex(/^[0-9]{4,8}$/, "PIN inválido"),
});

export const unpairSchema = z.object({ pin: z.string().regex(/^[0-9]{4,8}$/, "PIN inválido") });

const evidence = z.string().max(300_000).optional(); // data URL base64 (≈ 200 KB)
const liveness = z.object({
  /** passive = sin gesto: solo los modelos antifraude */
  method: z.enum(["blink", "head_turn", "passive"]),
  score: z.number().min(0).max(1),
});

export const facePunchSchema = z.object({
  clientUuid: z.uuid(),
  embedding: z.array(z.number()).length(1024),
  liveness,
  evidence,
  /** Solo para ponches que se tomaron sin conexión y se sincronizan después. */
  offline: z.object({ capturedAt: z.iso.datetime({ offset: true }) }).optional(),
});

export const manualPunchSchema = z.object({
  clientUuid: z.uuid(),
  cedula: z.string().trim().min(11).max(13),
  pin: z.string().regex(/^[0-9]{4,6}$/, "PIN inválido"),
  evidence,
});

export const changeTypeSchema = z.object({
  punchId: z.uuid(),
  type: z.enum(PUNCH_TYPES),
});

export type FacePunchInput = z.infer<typeof facePunchSchema>;
