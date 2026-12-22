import { createAdminClient } from "@/lib/supabase/admin";
import { verifySlipToken } from "@/lib/payroll/slip-link";
import { loadSlips } from "@/lib/payroll/slips";
import { renderPayslips, slipFileName } from "@/lib/payroll/payslip-pdf";

/** Volante compartido por enlace firmado (sin sesión). Vence a las 72 h; solo nóminas aprobadas o pagadas. */
export async function GET(_request: Request, ctx: RouteContext<"/volante/[token]">) {
  const { token } = await ctx.params;
  const itemId = verifySlipToken(decodeURIComponent(token));
  if (!itemId) return new Response("El enlace no es válido o ya venció. Pide uno nuevo.", { status: 410, headers: { "Content-Type": "text/plain; charset=utf-8" } });

  const admin = createAdminClient();
  const { data: item } = await admin.from("payroll_items").select("run_id, run:payroll_runs!inner(status)").eq("id", itemId).maybeSingle();
  if (!item || (item.run.status !== "approved" && item.run.status !== "paid")) {
    return new Response("Este volante ya no está disponible.", { status: 410, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
  const batch = await loadSlips(admin, item.run_id, { itemId });
  if (!batch) return new Response("Volante no encontrado", { status: 404 });
  const pdf = await renderPayslips(batch);
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${slipFileName(batch, batch.slips[0])}"`,
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
      "Referrer-Policy": "no-referrer",
    },
  });
}
