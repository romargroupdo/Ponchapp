import { Suspense } from "react";
import Link from "next/link";
import { ChevronRight, Wallet } from "lucide-react";
import { requireAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatMoney, todayInTz } from "@/lib/format";
import { periodContaining, type Frequency } from "@/lib/engine/payroll";
import { FREQUENCY_LABEL, PAYROLL_STATUS_LABEL, PAYROLL_STATUS_TONE } from "@/lib/payroll/labels";
import { Card, CardContent } from "@/components/ui/card";
import { Chip } from "@/components/brand/status";
import { Skeleton } from "@/components/ui/skeleton";
import { CurrentPayroll } from "./current-payroll";
import { NewRunDialog } from "./new-run-dialog";

export default async function PayrollPage() {
  const ctx = await requireAdmin();
  const supabase = await createClient();
  const today = todayInTz();
  const [{ data: company }, { data: branches }, { data: runs }] = await Promise.all([
    supabase.from("companies").select("pay_frequency, punch_lunch").eq("id", ctx.company.id).single(),
    supabase.from("branches").select("id, name").eq("company_id", ctx.company.id).eq("active", true).order("name"),
    supabase
      .from("payroll_runs")
      .select("id, period_start, period_end, status, totals, branch:branches(name), replaces_run_id, voided_reason")
      .eq("company_id", ctx.company.id)
      .order("period_start", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(60),
  ]);
  const frequency = (company?.pay_frequency ?? "biweekly") as Frequency;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-brand-muted">
          Flujo: <b className="text-white">borrador → revisión → aprobada → pagada</b>. Al aprobar, la asistencia y la producción del período se bloquean y se cobran las cuotas
          de préstamos. La app solo <b className="text-white">registra</b> los pagos: no mueve dinero.
        </p>
        <NewRunDialog suggested={periodContaining(today, frequency)} branches={branches ?? []} frequencyLabel={FREQUENCY_LABEL[frequency]} />
      </div>
      <Suspense fallback={<Skeleton className="h-72 rounded-3xl" />}>
        <CurrentPayroll ctx={ctx} frequency={frequency} punchLunch={company?.punch_lunch ?? true} />
      </Suspense>
      {(runs ?? []).length === 0 ? (
        <Card className="rounded-3xl">
          <CardContent className="flex flex-col items-center gap-3 p-10 text-center">
            <Wallet className="size-10 text-brand-label" />
            <p className="font-bold">Aún no hay nóminas</p>
            <p className="text-sm text-brand-muted">Crea la primera: se calcula sola con las horas y la producción del período.</p>
          </CardContent>
        </Card>
      ) : (
        <Card className="overflow-x-auto rounded-3xl p-0">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-brand-line text-left">
                <th className="label-caps px-4 py-3 !text-[0.68rem]">Período</th>
                <th className="label-caps px-2 py-3 !text-[0.68rem]">Sucursal</th>
                <th className="label-caps px-2 py-3 !text-[0.68rem]">Estado</th>
                <th className="label-caps px-2 py-3 text-right !text-[0.68rem]">Empleados</th>
                <th className="label-caps px-2 py-3 text-right !text-[0.68rem]">Bruto</th>
                <th className="label-caps px-2 py-3 text-right !text-[0.68rem]">Neto</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {runs!.map((r) => {
                const t = r.totals as { employees?: number; gross?: number; net?: number };
                return (
                  <tr key={r.id} className={`border-b border-brand-line/60 last:border-0 ${r.status === "voided" ? "opacity-55" : ""}`}>
                    <td className="px-4 py-3">
                      <Link href={`/nomina/${r.id}`} className="font-bold hover:text-brand-yellow">
                        {formatDate(r.period_start)} – {formatDate(r.period_end)}
                      </Link>
                      {r.replaces_run_id && <p className="text-xs text-brand-muted">Reemplaza una nómina anulada</p>}
                    </td>
                    <td className="px-2 py-3 text-brand-muted">{r.branch?.name ?? "Todas"}</td>
                    <td className="px-2 py-3">
                      <Chip tone={PAYROLL_STATUS_TONE[r.status]}>{PAYROLL_STATUS_LABEL[r.status]}</Chip>
                    </td>
                    <td className="px-2 py-3 text-right tabular-nums">{t.employees ?? "—"}</td>
                    <td className="px-2 py-3 text-right tabular-nums">{t.gross !== undefined ? formatMoney(t.gross) : "—"}</td>
                    <td className="px-2 py-3 text-right font-bold tabular-nums">{t.net !== undefined ? formatMoney(t.net) : "—"}</td>
                    <td className="px-4 py-3 text-right">
                      <Link href={`/nomina/${r.id}`} aria-label="Abrir nómina" className="inline-flex text-brand-muted hover:text-white">
                        <ChevronRight className="size-5" />
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
