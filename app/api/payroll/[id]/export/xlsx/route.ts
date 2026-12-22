import writeXlsxFile, { type Row } from "write-excel-file/node";
import { getAuthContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatCedula } from "@/lib/format";
import { PAY_TYPE_LABEL, PAYROLL_STATUS_LABEL } from "@/lib/payroll/labels";

const H = (v: string) => ({ value: v, fontWeight: "bold" as const, backgroundColor: "#FFD43B" });
const money = (n: number | string) => ({ value: Number(n), type: Number, format: "#,##0.00" });
const hours = (min: number) => ({ value: Math.round((min / 60) * 100) / 100, type: Number, format: "0.00" });

/** Nómina en Excel: hoja "Resumen" (un empleado por fila) y hoja "Detalle" (cada línea del volante). Solo admin. */
export async function GET(_request: Request, ctx: RouteContext<"/api/payroll/[id]/export/xlsx">) {
  const auth = await getAuthContext();
  if (!auth || auth.role !== "admin") return new Response("No autorizado", { status: 403 });
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Solicitud inválida", { status: 400 });
  const supabase = await createClient();
  const { data: run } = await supabase.from("payroll_runs").select("id, period_start, period_end, status").eq("id", id).eq("company_id", auth.company.id).maybeSingle();
  if (!run) return new Response("Nómina no encontrada", { status: 404 });
  const [{ data: items }, { data: lines }] = await Promise.all([
    supabase.from("payroll_items").select("*").eq("run_id", id),
    supabase.from("payroll_item_lines").select("item_id, kind, code, description, quantity, rate, amount, sort").eq("run_id", id).order("sort"),
  ]);
  type Snap = { name: string; code: string; cedula: string; branch: string | null; position: string | null };
  const sorted = [...(items ?? [])].sort((a, b) => (a.employee_snapshot as Snap).name.localeCompare((b.employee_snapshot as Snap).name, "es"));

  const summary: Row[] = [
    [`Nómina ${run.period_start} a ${run.period_end} · ${PAYROLL_STATUS_LABEL[run.status]}`],
    [],
    ["Código", "Empleado", "Cédula", "Sucursal", "Tipo", "Tarifa/h", "Horas normales", "Extra tramo 1", "Extra tramo 2", "Nocturnas", "Feriado", "Descanso", "Producción", "Bonos", "Bruto", "SFS", "AFP", "ISR", "Préstamos", "Otros desc.", "Total desc.", "Neto"].map(H),
    ...sorted.map((i) => {
      const s = i.employee_snapshot as Snap;
      return [
        s.code,
        s.name,
        formatCedula(s.cedula),
        s.branch ?? "",
        PAY_TYPE_LABEL[i.pay_type],
        money(i.hourly_rate),
        hours(i.regular_min),
        hours(i.ot1_min),
        hours(i.ot2_min),
        hours(i.night_min),
        hours(i.holiday_min),
        hours(i.rest_day_min),
        money(i.production_amount),
        money(i.bonus_amount),
        money(i.gross),
        money(i.tss_sfs),
        money(i.tss_afp),
        money(i.isr),
        money(i.loan_deductions),
        money(i.other_deductions),
        money(i.total_deductions),
        { ...money(i.net), fontWeight: "bold" as const },
      ];
    }),
  ];
  const sum = (k: "gross" | "tss_sfs" | "tss_afp" | "isr" | "loan_deductions" | "other_deductions" | "total_deductions" | "net") =>
    money(Math.round(sorted.reduce((a, i) => a + Number(i[k]) * 100, 0)) / 100);
  summary.push([{ value: "TOTAL", fontWeight: "bold" }, ...Array(13).fill(null), sum("gross"), sum("tss_sfs"), sum("tss_afp"), sum("isr"), sum("loan_deductions"), sum("other_deductions"), sum("total_deductions"), { ...sum("net"), fontWeight: "bold" }]);

  const byItem = new Map(sorted.map((i) => [i.id, i.employee_snapshot as Snap]));
  const detail: Row[] = [
    ["Código", "Empleado", "Tipo", "Concepto", "Descripción", "Cantidad", "Tarifa", "Monto"].map(H),
    ...(lines ?? [])
      .filter((l) => byItem.has(l.item_id))
      .sort((a, b) => byItem.get(a.item_id)!.name.localeCompare(byItem.get(b.item_id)!.name, "es") || a.sort - b.sort)
      .map((l) => [
        byItem.get(l.item_id)!.code,
        byItem.get(l.item_id)!.name,
        l.kind === "income" ? "Ingreso" : "Descuento",
        l.code,
        l.description,
        l.quantity === null ? null : { value: Number(l.quantity), type: Number, format: "0.00" },
        l.rate === null ? null : money(l.rate),
        money(l.amount),
      ]),
  ];

  const buffer = await writeXlsxFile([
    { data: summary, sheet: "Resumen", stickyRowsCount: 3, columns: [{ width: 10 }, { width: 26 }, { width: 15 }, { width: 18 }, { width: 11 }, ...Array(17).fill({ width: 13 })] },
    { data: detail, sheet: "Detalle", stickyRowsCount: 1, columns: [{ width: 10 }, { width: 26 }, { width: 11 }, { width: 12 }, { width: 34 }, { width: 10 }, { width: 12 }, { width: 14 }] },
  ]).toBuffer();
  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="nomina-${run.period_start}_${run.period_end}.xlsx"`,
      "Cache-Control": "private, no-store",
    },
  });
}
