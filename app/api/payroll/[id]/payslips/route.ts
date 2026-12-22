import type { NextRequest } from "next/server";
import { getAuthContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { loadSlips } from "@/lib/payroll/slips";
import { renderPayslips, slipFileName } from "@/lib/payroll/payslip-pdf";

const UUID = /^[0-9a-f-]{36}$/i;

/**
 * Volantes en PDF, generados al vuelo (no se guardan).
 * Admin: todos o uno (?empleado=). Empleado: solo el suyo y solo de nóminas aprobadas o pagadas (RLS).
 */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/payroll/[id]/payslips">) {
  const auth = await getAuthContext();
  if (!auth) return new Response("Inicia sesión", { status: 401 });
  const { id } = await ctx.params;
  const employeeId = request.nextUrl.searchParams.get("empleado") ?? undefined;
  if (!UUID.test(id) || (employeeId && !UUID.test(employeeId))) return new Response("Solicitud inválida", { status: 400 });

  const supabase = await createClient();
  const batch = await loadSlips(supabase, id, { employeeId });
  if (!batch) return new Response("Volante no encontrado", { status: 404 });
  const pdf = await renderPayslips(batch);
  const name = slipFileName(batch, batch.slips.length === 1 ? batch.slips[0] : undefined);
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${name}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
