import { getAuthContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { decryptBankAccount } from "@/lib/crypto/bank-account";
import { csvCell } from "@/lib/production/csv";

/**
 * Archivo para el pago masivo en el banco (CSV genérico): cédula, nombre, banco, tipo de
 * cuenta, número de cuenta, monto y referencia. Solo admin y solo nóminas aprobadas o pagadas.
 * Los números de cuenta se descifran aquí (nunca salen al navegador en otro lugar) y la
 * descarga queda en la auditoría. Los empleados sin cuenta se omiten (cobran en efectivo o cheque).
 */
export async function GET(_request: Request, ctx: RouteContext<"/api/payroll/[id]/export/bank">) {
  const auth = await getAuthContext();
  if (!auth || auth.role !== "admin") return new Response("No autorizado", { status: 403 });
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Solicitud inválida", { status: 400 });
  const supabase = await createClient();
  const { data: run } = await supabase.from("payroll_runs").select("id, company_id, period_start, period_end, status").eq("id", id).eq("company_id", auth.company.id).maybeSingle();
  if (!run) return new Response("Nómina no encontrada", { status: 404 });
  if (run.status !== "approved" && run.status !== "paid") return new Response("Solo se exporta una nómina aprobada o pagada", { status: 409 });

  const { data: items } = await supabase.from("payroll_items").select("employee_id, net, employee_snapshot").eq("run_id", id).gt("net", 0);
  // Las cuentas cifradas: el admin puede leerlas por RLS, pero se usa la service role para no
  // depender de ello y se filtra por los empleados de esta nómina (ya autorizada arriba).
  const admin = createAdminClient();
  const ids = (items ?? []).map((i) => i.employee_id);
  const { data: comps } = await admin
    .from("employee_compensation")
    .select("employee_id, bank_account_enc, bank_account_type, bank:banks(name, code)")
    .eq("company_id", auth.company.id)
    .in("employee_id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
  const compMap = new Map((comps ?? []).map((c) => [c.employee_id, c]));

  const ref = `NOMINA ${run.period_start.slice(8, 10)}/${run.period_start.slice(5, 7)}-${run.period_end.slice(8, 10)}/${run.period_end.slice(5, 7)}`;
  const rows: string[] = ["cedula,nombre,banco,codigo_banco,tipo_cuenta,cuenta,monto,referencia"];
  let omitted = 0;
  let total = 0;
  for (const i of (items ?? []).sort((a, b) => (a.employee_snapshot as { name: string }).name.localeCompare((b.employee_snapshot as { name: string }).name, "es"))) {
    const snap = i.employee_snapshot as { name: string; cedula: string };
    const c = compMap.get(i.employee_id);
    if (!c?.bank_account_enc || !c.bank) {
      omitted++;
      continue;
    }
    let account: string;
    try {
      account = decryptBankAccount(c.bank_account_enc);
    } catch {
      omitted++;
      continue;
    }
    total += Math.round(Number(i.net) * 100);
    rows.push(
      [snap.cedula, snap.name.toUpperCase(), c.bank.name, c.bank.code ?? "", c.bank_account_type === "checking" ? "CORRIENTE" : "AHORRO", account, Number(i.net).toFixed(2), ref].map(csvCell).join(","),
    );
  }

  await admin.from("audit_log").insert({
    company_id: auth.company.id,
    table_name: "bank_export",
    record_id: run.id,
    action: "insert",
    new_data: { rows: rows.length - 1, omitted, total: total / 100 },
    reason: "Descargó el archivo de pago para el banco",
    actor_id: auth.user.id,
    actor_kind: "user",
  });

  return new Response("\uFEFF" + rows.join("\r\n") + "\r\n", {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="pago-banco-${run.period_start}_${run.period_end}.csv"`,
      "Cache-Control": "private, no-store",
      "X-Omitidos": String(omitted),
    },
  });
}
