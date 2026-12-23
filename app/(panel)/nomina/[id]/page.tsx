import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, ArrowLeft, FileSpreadsheet, FileText, Landmark } from "lucide-react";
import { requireAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatInTz, formatMoney, todayInTz } from "@/lib/format";
import { formatHours } from "@/lib/schedules";
import { FREQUENCY_LABEL, PAY_TYPE_LABEL, PAYMENT_METHOD_LABEL, PAYROLL_STATUS_LABEL, PAYROLL_STATUS_TONE } from "@/lib/payroll/labels";
import type { RunTotals } from "@/lib/payroll/generate";
import { isPartialPayroll, periodContaining } from "@/lib/engine/payroll";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/brand/status";
import { AdjustmentDialog, DeleteAdjustmentButton, PaymentDialog, RunActions, ShareSlipButton } from "./run-controls";

export default async function PayrollRunPage({ params }: PageProps<"/nomina/[id]">) {
  const ctx = await requireAdmin();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const { data: run } = await supabase.from("payroll_runs").select("*, branch:branches(name)").eq("id", id).eq("company_id", ctx.company.id).maybeSingle();
  if (!run) notFound();

  const [{ data: items }, { data: lines }, { data: adjustments }, { data: payments }, { data: replacement }] = await Promise.all([
    supabase.from("payroll_items").select("*").eq("run_id", id),
    supabase.from("payroll_item_lines").select("item_id, kind, code, description, quantity, rate, amount, sort").eq("run_id", id).order("sort"),
    supabase.from("payroll_adjustments").select("id, employee_id, kind, description, amount").eq("run_id", id).order("created_at"),
    supabase.from("payroll_payments").select("id, payroll_item_id, method, reference, paid_at, amount").eq("run_id", id).order("created_at"),
    supabase.from("payroll_runs").select("id").eq("replaces_run_id", id).maybeSingle(),
  ]);
  const editable = run.status === "draft" || run.status === "review";
  const t = (run.totals ?? {}) as Partial<RunTotals>;
  const snap = (i: { employee_snapshot: unknown }) => i.employee_snapshot as { name: string; code: string; position: string | null; branch: string | null; bank: string | null; account_last4: string | null };
  const sorted = [...(items ?? [])].sort((a, b) => snap(a).name.localeCompare(snap(b).name, "es"));
  const linesByItem = new Map<string, NonNullable<typeof lines>>();
  for (const l of lines ?? []) linesByItem.set(l.item_id, [...(linesByItem.get(l.item_id) ?? []), l]);
  const paidItems = new Set((payments ?? []).map((p) => p.payroll_item_id).filter(Boolean));
  const batchPaid = (payments ?? []).some((p) => p.payroll_item_id === null);
  const withWarnings = sorted.filter((i) => i.warnings.length > 0);
  const employeesForAdjust = sorted.map((i) => ({ id: i.employee_id, name: snap(i).name }));

  return (
    <div className="space-y-6">
      <Link href="/nomina" className="inline-flex items-center gap-1 text-sm font-bold text-brand-muted hover:text-white">
        <ArrowLeft className="size-4" /> Todas las nóminas
      </Link>

      <Card className="rounded-3xl">
        <CardContent className="space-y-5 p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Chip tone={PAYROLL_STATUS_TONE[run.status]}>{PAYROLL_STATUS_LABEL[run.status]}</Chip>
                <span className="label-caps">{FREQUENCY_LABEL[run.frequency]}</span>
              </div>
              <h2 className="font-heading text-3xl font-black">
                {formatDate(run.period_start)} – {formatDate(run.period_end)}
              </h2>
              <p className="text-sm text-brand-muted">
                {run.branch?.name ?? "Todas las sucursales"}
                {run.pay_date && ` · Pago: ${formatDate(run.pay_date)}`}
                {run.generated_at && ` · Calculada ${formatInTz(run.generated_at, "d MMM, h:mm a")}`}
              </p>
              {run.note && <p className="text-sm">{run.note}</p>}
            </div>
            <RunActions runId={run.id} status={run.status} hasItems={sorted.length > 0} hasWarnings={withWarnings.length > 0} />
          </div>

          {(() => {
            const std = periodContaining(run.period_start, run.frequency);
            return std.start !== run.period_start || std.end !== run.period_end ? (
              <p className="rounded-2xl bg-status-excused/10 p-3 text-sm text-status-excused">
                El período no coincide con la frecuencia de pago ({FREQUENCY_LABEL[run.frequency].toLowerCase()}: {formatDate(std.start)} – {formatDate(std.end)}). Los topes de la TSS y el
                ISR se calculan como si fuera un período {FREQUENCY_LABEL[run.frequency].toLowerCase()} completo.
              </p>
            ) : null;
          })()}
          {editable && run.generated_at && isPartialPayroll(todayInTz(undefined, new Date(run.generated_at)), run.period_end) && (
            <p className="rounded-2xl bg-status-late/10 p-3 text-sm text-status-late">
              Nómina parcial: incluye los días hasta el {formatDate(todayInTz(undefined, new Date(run.generated_at)))}. Para aprobarla, recalcúlala cuando termine el período (
              {formatDate(run.period_end)}).
            </p>
          )}
          {run.status === "voided" && (
            <p className="rounded-2xl bg-status-absent/10 p-4 text-sm">
              <b className="text-status-absent">Anulada</b> {run.voided_at && `el ${formatInTz(run.voided_at, "d MMM yyyy, h:mm a")}`}: {run.voided_reason}
              {replacement && (
                <>
                  {" "}
                  ·{" "}
                  <Link href={`/nomina/${replacement.id}`} className="font-bold text-brand-yellow hover:underline">
                    Ver la nómina que la reemplaza
                  </Link>
                </>
              )}
            </p>
          )}
          {run.replaces_run_id && (
            <p className="text-sm text-brand-muted">
              Reemplaza a una{" "}
              <Link href={`/nomina/${run.replaces_run_id}`} className="font-bold text-brand-yellow hover:underline">
                nómina anulada
              </Link>
              .
            </p>
          )}

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: "Empleados", value: String(t.employees ?? 0) },
              { label: "Bruto", value: formatMoney(t.gross ?? 0) },
              { label: "Descuentos", value: formatMoney(t.deductions ?? 0), hint: `TSS ${formatMoney((t.sfs ?? 0) + (t.afp ?? 0))} · ISR ${formatMoney(t.isr ?? 0)} · Préstamos ${formatMoney(t.loans ?? 0)}` },
              { label: "Neto a pagar", value: formatMoney(t.net ?? 0), yellow: true },
            ].map((c) => (
              <div key={c.label} className="rounded-2xl bg-brand-navy/50 p-4">
                <p className="label-caps">{c.label}</p>
                <p className={`break-words font-heading text-2xl font-black tabular-nums ${c.yellow ? "text-brand-yellow" : ""}`}>{c.value}</p>
                {c.hint && <p className="text-xs text-brand-muted">{c.hint}</p>}
              </div>
            ))}
          </div>

          {sorted.length > 0 && (
            <div className="flex flex-wrap gap-2 border-t border-brand-line pt-4">
              <Button asChild variant="outline" size="sm">
                <a href={`/api/payroll/${run.id}/payslips`} target="_blank" rel="noopener">
                  <FileText /> Volantes PDF
                </a>
              </Button>
              <Button asChild variant="outline" size="sm">
                <a href={`/api/payroll/${run.id}/export/xlsx`}>
                  <FileSpreadsheet /> Excel
                </a>
              </Button>
              {(run.status === "approved" || run.status === "paid") && (
                <Button asChild variant="outline" size="sm">
                  <a href={`/api/payroll/${run.id}/export/bank`}>
                    <Landmark /> Archivo para el banco
                  </a>
                </Button>
              )}
              {run.status === "approved" && !batchPaid && <PaymentDialog runId={run.id} today={todayInTz()} items={sorted.filter((i) => !paidItems.has(i.id)).map((i) => ({ id: i.id, name: snap(i).name, net: Number(i.net) }))} />}
              {editable && <AdjustmentDialog runId={run.id} employees={employeesForAdjust} />}
            </div>
          )}
        </CardContent>
      </Card>

      {sorted.length === 0 && run.status !== "voided" && (
        <Card className="rounded-3xl">
          <CardContent className="p-8 text-center text-sm text-brand-muted">
            {(t.skipped ?? 0) > 0
              ? `Ningún empleado tuvo ingresos en el período (${t.skipped} sin horas ni producción).`
              : "La nómina aún no se ha calculado. Usa el botón Recalcular."}
          </CardContent>
        </Card>
      )}

      {withWarnings.length > 0 && editable && (
        <Card className="rounded-3xl border border-status-late/40">
          <CardContent className="space-y-2 p-5">
            <p className="flex items-center gap-2 font-bold text-status-late">
              <AlertTriangle className="size-4" /> Revisa antes de aprobar
            </p>
            <ul className="space-y-1 text-sm">
              {withWarnings.flatMap((i) =>
                i.warnings.map((w) => (
                  <li key={`${i.id}-${w}`}>
                    <b>{snap(i).name}:</b> {w}
                  </li>
                )),
              )}
            </ul>
          </CardContent>
        </Card>
      )}

      {(adjustments ?? []).length > 0 && (
        <section className="space-y-2">
          <h3 className="label-caps">Ajustes de esta nómina</h3>
          <Card className="rounded-3xl p-0">
            <ul className="divide-y divide-brand-line">
              {adjustments!.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm">
                  <span>
                    <b>{employeesForAdjust.find((e) => e.id === a.employee_id)?.name ?? "Empleado"}</b> · {a.description}
                  </span>
                  <span className="flex items-center gap-2">
                    <b className={a.kind === "income" ? "text-status-present" : "text-status-absent"}>
                      {a.kind === "income" ? "+" : "−"}
                      {formatMoney(Number(a.amount))}
                    </b>
                    {editable && <DeleteAdjustmentButton id={a.id} runId={run.id} />}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      )}

      {sorted.length > 0 && (
        <section className="space-y-2">
          <h3 className="label-caps">Volantes</h3>
          <div className="space-y-2">
            {sorted.map((i) => {
              const s = snap(i);
              const itemLines = linesByItem.get(i.id) ?? [];
              const payment = (payments ?? []).find((p) => p.payroll_item_id === i.id);
              return (
                <details key={i.id} className="group rounded-3xl bg-brand-card">
                  <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 px-5 py-4">
                    <div>
                      <p className="font-bold">
                        {s.name} {i.warnings.length > 0 && <AlertTriangle className="ml-1 inline size-4 text-status-late" aria-label="Con avisos" />}
                      </p>
                      <p className="text-xs text-brand-muted">
                        {s.code} · {PAY_TYPE_LABEL[i.pay_type]}
                        {i.pay_type !== "piece" && ` · ${formatHours(i.regular_min + i.ot1_min + i.ot2_min + i.holiday_min + i.rest_day_min)} h`}
                        {(payment || batchPaid) && " · Pagado"}
                      </p>
                    </div>
                    <div className="flex items-center gap-5 text-right text-sm">
                      <div className="hidden sm:block">
                        <p className="label-caps !text-[0.6rem]">Bruto</p>
                        <p className="tabular-nums">{formatMoney(Number(i.gross))}</p>
                      </div>
                      <div className="hidden sm:block">
                        <p className="label-caps !text-[0.6rem]">Descuentos</p>
                        <p className="tabular-nums">{formatMoney(Number(i.total_deductions))}</p>
                      </div>
                      <div>
                        <p className="label-caps !text-[0.6rem]">Neto</p>
                        <p className="font-heading text-lg font-black tabular-nums text-brand-yellow">{formatMoney(Number(i.net))}</p>
                      </div>
                    </div>
                  </summary>
                  <div className="grid gap-4 border-t border-brand-line px-5 py-4 md:grid-cols-2">
                    {(["income", "deduction"] as const).map((kind) => (
                      <div key={kind}>
                        <p className="label-caps mb-1">{kind === "income" ? "Ingresos" : "Descuentos"}</p>
                        <table className="w-full text-sm">
                          <tbody>
                            {itemLines
                              .filter((l) => l.kind === kind)
                              .map((l, n) => (
                                <tr key={n} className="border-b border-brand-line/50 last:border-0">
                                  <td className="py-1.5 pr-2">
                                    {l.description}
                                    {l.quantity !== null && l.rate !== null && (
                                      <span className="block text-xs text-brand-muted">
                                        {Number(l.quantity).toLocaleString("es-DO")} h × {formatMoney(Number(l.rate))}
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-1.5 text-right tabular-nums">{formatMoney(Number(l.amount))}</td>
                                </tr>
                              ))}
                            {itemLines.filter((l) => l.kind === kind).length === 0 && (
                              <tr>
                                <td className="py-1.5 text-brand-muted">—</td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    ))}
                    <div className="flex flex-wrap items-center justify-between gap-2 md:col-span-2">
                      <p className="text-xs text-brand-muted">
                        {s.bank && s.account_last4 ? `${s.bank} · cuenta terminada en ${s.account_last4}` : "Sin cuenta bancaria registrada (cobra en efectivo o cheque)"}
                        {payment && ` · Pagado el ${formatDate(payment.paid_at)} (${PAYMENT_METHOD_LABEL[payment.method]}${payment.reference ? ` ${payment.reference}` : ""})`}
                      </p>
                      <div className="flex gap-2">
                        <Button asChild variant="ghost" size="sm">
                          <a href={`/api/payroll/${run.id}/payslips?empleado=${i.employee_id}`} target="_blank" rel="noopener">
                            <FileText /> Volante
                          </a>
                        </Button>
                        {(run.status === "approved" || run.status === "paid") && <ShareSlipButton itemId={i.id} />}
                      </div>
                    </div>
                  </div>
                </details>
              );
            })}
          </div>
        </section>
      )}

      {(payments ?? []).length > 0 && (
        <section className="space-y-2">
          <h3 className="label-caps">Pagos registrados</h3>
          <Card className="rounded-3xl p-0">
            <ul className="divide-y divide-brand-line text-sm">
              {payments!.map((p) => (
                <li key={p.id} className="flex flex-wrap justify-between gap-2 px-5 py-3">
                  <span>
                    {formatDate(p.paid_at)} · {PAYMENT_METHOD_LABEL[p.method]}
                    {p.reference && ` · Ref. ${p.reference}`} · {p.payroll_item_id ? snap(sorted.find((i) => i.id === p.payroll_item_id) ?? { employee_snapshot: { name: "Empleado" } }).name : "Todo el lote"}
                  </span>
                  <b className="tabular-nums">{formatMoney(Number(p.amount))}</b>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      )}
    </div>
  );
}
