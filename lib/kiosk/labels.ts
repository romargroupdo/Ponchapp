export type PunchType = "in" | "lunch_out" | "lunch_in" | "out";

export const PUNCH_TYPE_LABEL: Record<PunchType, string> = {
  in: "Entrada",
  lunch_out: "Salida a almuerzo",
  lunch_in: "Regreso de almuerzo",
  out: "Salida",
};

export const PUNCH_TYPE_SHORT: Record<PunchType, string> = {
  in: "Entrada",
  lunch_out: "Almuerzo",
  lunch_in: "Regreso",
  out: "Salida",
};

/** Clases de color por tipo (texto y fondo suave) */
export const PUNCH_TYPE_TONE: Record<PunchType, { text: string; bg: string; ring: string }> = {
  in: { text: "text-status-present", bg: "bg-status-present/15", ring: "ring-status-present" },
  lunch_out: { text: "text-status-excused", bg: "bg-status-excused/15", ring: "ring-status-excused" },
  lunch_in: { text: "text-status-excused", bg: "bg-status-excused/15", ring: "ring-status-excused" },
  out: { text: "text-brand-yellow", bg: "bg-brand-yellow/15", ring: "ring-brand-yellow" },
};

export const PUNCH_SOURCE_LABEL: Record<string, string> = {
  face: "Rostro",
  manual_pin: "Cédula + PIN",
  supervisor: "Supervisor",
  offline_sync: "Sin conexión",
};

export const PUNCH_TYPES: PunchType[] = ["in", "lunch_out", "lunch_in", "out"];

/**
 * Tipos que se pueden elegir. Si la empresa no poncha el almuerzo, solo entrada y salida
 * (más el tipo actual del ponche, para poder corregir uno de almuerzo anterior).
 */
export function punchTypeOptions(punchLunch: boolean, current?: PunchType): PunchType[] {
  return PUNCH_TYPES.filter((t) => punchLunch || t === "in" || t === "out" || t === current);
}
