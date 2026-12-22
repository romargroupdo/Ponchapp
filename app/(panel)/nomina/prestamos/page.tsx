import Link from "next/link";
import { HandCoins } from "lucide-react";
import { requireAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatMoney, todayInTz } from "@/lib/format";
import { LOAN_KIND_LABEL, LOAN_STATUS_LABEL } from "@/lib/payroll/labels";
import { Card, CardContent } from "@/components/ui/card";
import { Chip } from "@/components/brand/status";
import { cn } from "@/lib/utils";
import { CancelLoanButton, NewLoanDialog } from "./loan-dialogs";

export default async function LoansPage({ searchParams }: PageProps<"/nomina/prestamos">) {
  const ctx = await requireAdmin();
  const { ver } = await searchParams;
  const history = ver === "historial";
  const supabase = await createClient();
  let q = supabase
    .from("loans")
    .select("id, employee_id, kind, principal, installments, installment_amount, balance, start_date, status, note, created_at, employee:employees(first_name, last_name, code), payments:loan_payments(amount, created_at)")
    .eq("company_id", ctx.company.id)
    .order("created_at", { ascending: false })
    .limit(200);
  q = history ? q.neq("status", "active") : q.eq("status", "active");
  const [{ data: loans }, { data: employees }] = await Promise.all([
    q,
    supabase.from("employees").select("id, first_name, last_name").eq("company_id", ctx.company.id).eq("status", "active").order("first_name"),
  ]);
  const outstanding = (loans ?? []).filter((l) => l.status === "active").reduce((a, l) => a + Number(l.balance), 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          {[
            { href: "/nomina/prestamos", label: "Activos", active: !history },
            { href: "/nomina/prestamos?ver=historial", label: "Saldados y cancelados", active: history },
          ].map((t) => (
            <Link key={t.href} href={t.href} className={cn("rounded-full px-4 py-2 text-sm font-bold transition", t.active ? "bg-brand-yellow text-brand-navy" : "bg-brand-card text-brand-muted hover:text-white")}>
              {t.label}
            </Link>
          ))}
        </div>
        <NewLoanDialog employees={(employees ?? []).map((e) => ({ id: e.id, name: `${e.first_name} ${e.last_name}` }))} today={todayInTz()} />
      </div>
      {!history && (loans ?? []).length > 0 && (
        <p className="text-sm text-brand-muted">
          Saldo pendiente total: <b className="text-white">{formatMoney(outstanding)}</b>. Las cuotas se cobran al <b className="text-white">aprobar</b> cada nómina y se devuelven si se anula.
        </p>
      )}
      {(loans ?? []).length === 0 ? (
        <Card className="rounded-3xl">
          <CardContent className="flex flex-col items-center gap-3 p-10 text-center">
            <HandCoins className="size-10 text-brand-label" />
            <p className="font-bold">{history ? "Sin historial" : "No hay préstamos ni avances activos"}</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {loans!.map((l) => {
            const name = l.employee ? `${l.employee.first_name} ${l.employee.last_name}` : "—";
            const paid = Number(l.principal) - Number(l.balance);
            const pct = Math.round((paid / Number(l.principal)) * 100);
            return (
              <Card key={l.id} className="rounded-3xl">
                <CardContent className="space-y-3 p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="label-caps">{LOAN_KIND_LABEL[l.kind]}</p>
                      <p className="font-heading text-lg font-black">{name}</p>
                      {l.note && <p className="text-sm text-brand-muted">{l.note}</p>}
                    </div>
                    <Chip tone={l.status === "active" ? "warn" : l.status === "paid" ? "good" : "neutral"}>{LOAN_STATUS_LABEL[l.status]}</Chip>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-brand-navy" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                    <div className="h-full rounded-full bg-status-present" style={{ width: `${pct}%` }} />
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-sm">
                    <div>
                      <p className="label-caps !text-[0.6rem]">Monto</p>
                      <p className="font-bold tabular-nums">{formatMoney(Number(l.principal))}</p>
                    </div>
                    <div>
                      <p className="label-caps !text-[0.6rem]">Cuota</p>
                      <p className="font-bold tabular-nums">
                        {formatMoney(Number(l.installment_amount))}
                        {l.installments > 1 && <span className="font-normal text-brand-muted"> × {l.installments}</span>}
                      </p>
                    </div>
                    <div>
                      <p className="label-caps !text-[0.6rem]">Saldo</p>
                      <p className="font-bold tabular-nums text-brand-yellow">{formatMoney(Number(l.balance))}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-brand-muted">
                    <span>
                      Desde {formatDate(l.start_date)} · {l.payments.length} cuota{l.payments.length === 1 ? "" : "s"} cobrada{l.payments.length === 1 ? "" : "s"}
                    </span>
                    {l.status === "active" && <CancelLoanButton id={l.id} label={`el ${LOAN_KIND_LABEL[l.kind].toLowerCase()} de ${name}`} />}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
