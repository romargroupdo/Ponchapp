import "server-only";
import { cache } from "react";
import type { AuthContext } from "@/lib/auth/session";
import { recomputeAttendance } from "./recompute";

/**
 * Recalcula [from, to] antes de mostrarlo. Hace falta porque las ausencias no las dispara
 * ningún ponche: si alguien falta, su día solo existe cuando alguien lo calcula.
 * El supervisor solo recalcula sus sucursales. Nunca rompe la página: si falla, se muestra
 * lo último calculado.
 */
export const ensureAttendance = cache(async (ctx: AuthContext, from: string, to: string) => {
  try {
    if (ctx.branchIds === null) {
      await recomputeAttendance({ companyId: ctx.company.id, from, to });
    } else {
      for (const branchId of ctx.branchIds) await recomputeAttendance({ companyId: ctx.company.id, from, to, branchId });
    }
    return true;
  } catch (e) {
    console.error("No se pudo recalcular la asistencia", e);
    return false;
  }
});
