import { getAuthContext } from "@/lib/auth/session";
import { buildReport } from "@/lib/reports/build";
import { reportToPdf } from "@/lib/reports/pdf";
import { reportToXlsx } from "@/lib/reports/xlsx";
import { REPORT_KINDS, reportFileName, type ReportKind } from "@/lib/reports/types";

/**
 * Descarga de un reporte: GET /api/reportes?tipo=asistencia&desde=AAAA-MM-DD&hasta=AAAA-MM-DD&sucursal=<id>&formato=xlsx|pdf
 * Corre con la sesión del usuario (RLS) y los mismos permisos de la página.
 */
export async function GET(request: Request) {
  const ctx = await getAuthContext();
  if (!ctx) return new Response("No autorizado", { status: 401 });
  const sp = new URL(request.url).searchParams;
  const kind = sp.get("tipo") as ReportKind;
  const format = sp.get("formato");
  if (!REPORT_KINDS.includes(kind) || (format !== "xlsx" && format !== "pdf")) return new Response("Solicitud inválida", { status: 400 });
  const branchId = sp.get("sucursal") || undefined;
  if (branchId && !/^[0-9a-f-]{36}$/i.test(branchId)) return new Response("Solicitud inválida", { status: 400 });
  const from = sp.get("desde") ?? "";
  const to = sp.get("hasta") ?? "";

  const result = await buildReport(ctx, { kind, from, to, branchId });
  if (!result.ok) return new Response(result.error, { status: result.status });

  const name = reportFileName(result.report, from, to, format);
  const body = format === "xlsx" ? await reportToXlsx(result.report) : await reportToPdf(result.report);
  return new Response(new Uint8Array(body), {
    headers: {
      "Content-Type": format === "xlsx" ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : "application/pdf",
      "Content-Disposition": `${format === "pdf" ? "inline" : "attachment"}; filename="${name}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
