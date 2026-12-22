import { HOUR, type Interval } from "./time";

export type PunchType = "in" | "lunch_out" | "lunch_in" | "out";
/** Ponche en milisegundos locales */
export type LocalPunch = { t: number; type: PunchType };

/** Una jornada: desde una entrada hasta su salida (o hasta donde se pudo reconstruir). */
export type Session = {
  start: number;
  /** null = sin salida (en curso o incompleta) */
  end: number | null;
  /** Tramos trabajados cerrados */
  segments: Interval[];
  /** Pausas de almuerzo ponchadas */
  lunches: Interval[];
  /** Tramo abierto (entró y no ha salido) */
  openSince: number | null;
  /** Está en almuerzo desde (salió a almorzar y no ha vuelto) */
  onLunchSince: number | null;
  issues: string[];
};

/** Una jornada no puede durar más que esto: si no hay salida, se considera incompleta. */
export const MAX_SESSION_MS = 16 * HOUR;

function newSession(t: number, issue?: string): Session {
  return { start: t, end: null, segments: [], lunches: [], openSince: t, onLunchSince: null, issues: issue ? [issue] : [] };
}

/**
 * Convierte la secuencia de ponches (ya ordenada y sin anulados) en jornadas.
 * Tolera errores comunes: entrada doble, salida sin entrada, almuerzo sin regreso, etc.,
 * dejando una nota en `issues` para que el supervisor lo revise.
 */
export function buildSessions(punches: LocalPunch[]): Session[] {
  const out: Session[] = [];
  let cur: Session | null = null;

  const close = (s: Session) => {
    out.push(s);
    cur = null;
  };

  for (const p of [...punches].sort((a, b) => a.t - b.t)) {
    if (cur && p.t - cur.start > MAX_SESSION_MS) {
      cur.issues.push("Falta la salida");
      close(cur);
    }
    const s: Session | null = cur;
    switch (p.type) {
      case "in": {
        if (s) {
          s.issues.push("Falta la salida");
          close(s);
        }
        cur = newSession(p.t);
        break;
      }
      case "lunch_out": {
        if (!s) {
          cur = newSession(p.t, "Falta la entrada");
          cur.openSince = null;
          cur.onLunchSince = p.t;
        } else if (s.openSince !== null) {
          s.segments.push([s.openSince, p.t]);
          s.openSince = null;
          s.onLunchSince = p.t;
        } else {
          s.issues.push("Salida a almuerzo repetida");
        }
        break;
      }
      case "lunch_in": {
        if (!s) {
          cur = newSession(p.t, "Falta la entrada");
        } else if (s.onLunchSince !== null) {
          s.lunches.push([s.onLunchSince, p.t]);
          s.onLunchSince = null;
          s.openSince = p.t;
        } else if (s.openSince === null) {
          s.openSince = p.t;
        } else {
          s.issues.push("Regreso de almuerzo sin salida a almuerzo");
        }
        break;
      }
      case "out": {
        if (!s) {
          const orphan = newSession(p.t, "Salida sin entrada");
          orphan.openSince = null;
          orphan.end = p.t;
          out.push(orphan);
          break;
        }
        if (s.openSince !== null) {
          s.segments.push([s.openSince, p.t]);
          s.openSince = null;
        } else if (s.onLunchSince !== null) {
          s.issues.push("No ponchó el regreso del almuerzo");
          s.onLunchSince = null;
        }
        s.end = p.t;
        close(s);
        break;
      }
    }
  }
  if (cur) out.push(cur);
  return out;
}

/** ¿Faltan ponches? (sin salida, sin entrada, etc.) */
export function isIncomplete(s: Session): boolean {
  return s.end === null || s.issues.some((i) => i.startsWith("Falta") || i === "Salida sin entrada" || i === "No ponchó el regreso del almuerzo");
}
