import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getAuthContext, SESSION_EXPIRED_URL } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { Logo } from "@/components/brand/logo";
import { BadgeLabel, PillTitle } from "@/components/brand/typography";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { FileText } from "lucide-react";
import { signOut } from "@/app/(auth)/actions";
import { formatCedula, formatDate, formatInTz, formatMoney, todayInTz } from "@/lib/format";
import { recomputeAttendance } from "@/lib/attendance/recompute";
import { addDays, weekStartOf } from "@/lib/engine/time";
import { formatHours } from "@/lib/schedules";
import { StatusBadge } from "@/components/brand/status";
import { loadProduction } from "@/lib/production/data";
import { fromCents, summarizeByEmployee } from "@/lib/engine/production";

export const metadata: Metadata = { title: "Mi portal" };

export default async function PortalPage() {
  const ctx = await getAuthContext();
  if (!ctx) redirect(SESSION_EXPIRED_URL);
  const supabase = await createClient();
  const { data: me } = await supabase
    .from("employees")
    .select("id, first_name, last_name, cedula, code, hire_date, branch:branches(name), position:positions(name)")
    .eq("user_id", ctx.user.id)
    .eq("company_id", ctx.company.id)
    .maybeSingle();

  // Mis horas: últimos 14 días (se recalcula solo lo de este empleado)
  const today = todayInTz();
  const from = addDays(today, -13);
  let days: {
    work_date: string;
    status: "present" | "late" | "absent" | "excused" | "holiday" | "rest" | "incomplete";
    first_in: string | null;
    last_out: string | null;
    worked_min: number;
    ot_tier1_min: number;
    ot_tier2_min: number;
    issues: string[];
  }[] = [];
  if (me) {
    try {
      await recomputeAttendance({ companyId: ctx.company.id, employeeIds: [me.id], from, to: today });
    } catch (e) {
      console.error(e);
    }
    const { data } = await supabase
      .from("attendance_days")
      .select("work_date, status, first_in, last_out, worked_min, ot_tier1_min, ot_tier2_min, issues")
      .eq("employee_id", me.id)
      .gte("work_date", from)
      .order("work_date", { ascending: false });
    days = (data ?? []).filter((d) => d.status !== "rest");
  }
  const weekStart = weekStartOf(today, 1);
  const thisWeek = days.filter((d) => d.work_date >= weekStart);
  const weekWorked = thisWeek.reduce((a, d) => a + d.worked_min, 0);
  const weekExtra = thisWeek.reduce((a, d) => a + d.ot_tier1_min + d.ot_tier2_min, 0);
  // Mi producción: mismos 14 días
  const production = me ? await loadProduction(ctx, from, today, { employeeId: me.id }) : null;
  const prodItems = new Map((production?.items ?? []).map((i) => [i.id, i]));
  const prodSummary = production ? summarizeByEmployee(production.results).get(me!.id) : undefined;
  const prodDays = [...(production?.results ?? [])].reverse();
  // Mis volantes: RLS solo deja ver nóminas aprobadas o pagadas
  const [{ data: slips }, { data: myLoans }] = me
    ? await Promise.all([
        supabase
          .from("payroll_items")
          .select("id, run_id, gross, total_deductions, net, run:payroll_runs!inner(period_start, period_end, status, pay_date)")
          .eq("employee_id", me.id)
          .order("run(period_start)", { ascending: false })
          .limit(12),
        supabase.from("loans").select("id, kind, principal, balance, installment_amount").eq("employee_id", me.id).eq("status", "active"),
      ])
    : [{ data: [] }, { data: [] }];
  const qty = (n: number) => n.toLocaleString("es-DO", { maximumFractionDigits: 2 });
  const time = (iso: string | null) => (iso ? formatInTz(iso, "h:mm a") : "—");

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8">
      <header className="mb-10 flex items-center justify-between">
        <Logo size="sm" />
        <form action={signOut}>
          <Button variant="ghost" size="sm">
            Cerrar sesión
          </Button>
        </form>
      </header>
      <BadgeLabel badge="PORTAL">EMPLEADO</BadgeLabel>
      <PillTitle className="mt-3" pill={me ? `${me.first_name}.` : "aquí."}>
        Hola,
      </PillTitle>
      <Card className="mt-8 rounded-3xl">
        <CardContent className="grid gap-4 p-6 sm:grid-cols-2">
          {me ? (
            <>
              <Info label="Código" value={me.code} />
              <Info label="Cédula" value={formatCedula(me.cedula)} />
              <Info label="Sucursal" value={me.branch?.name ?? "—"} />
              <Info label="Puesto" value={me.position?.name ?? "—"} />
              <Info label="Fecha de ingreso" value={formatDate(me.hire_date)} />
            </>
          ) : (
            <p className="text-brand-muted">Tu usuario aún no está vinculado a un empleado. Pídele a tu supervisor que lo vincule.</p>
          )}
        </CardContent>
      </Card>
      {me && (
        <section className="mt-10 space-y-4">
          <h2 className="font-heading text-2xl font-black">Mis horas</h2>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-brand-card p-4">
              <p className="label-caps !text-[0.62rem]">Esta semana</p>
              <p className="font-heading text-3xl font-black tabular-nums">{formatHours(weekWorked)}</p>
            </div>
            <div className="rounded-2xl bg-brand-card p-4">
              <p className="label-caps !text-[0.62rem]">Horas extra</p>
              <p className="font-heading text-3xl font-black tabular-nums text-brand-yellow">{formatHours(weekExtra)}</p>
            </div>
          </div>
          <Card className="rounded-3xl">
            <CardContent className="divide-y divide-brand-line p-0">
              {days.map((d) => (
                <div key={d.work_date} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                  <div>
                    <p className="font-bold first-letter:uppercase">{formatInTz(`${d.work_date}T12:00:00-04:00`, "EEEE d 'de' MMMM")}</p>
                    <p className="text-sm text-brand-muted tabular-nums">
                      {time(d.first_in)} → {d.issues.includes("Jornada en curso") ? "en curso" : time(d.last_out)}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-heading text-lg font-black tabular-nums">{formatHours(d.worked_min)}</span>
                    <StatusBadge status={d.status} />
                  </div>
                </div>
              ))}
              {days.length === 0 && <p className="p-6 text-sm text-brand-muted">Aún no hay días registrados en las últimas dos semanas.</p>}
            </CardContent>
          </Card>
          <p className="text-sm text-brand-muted">
            Si ves un error en tus horas, avísale a tu supervisor para que corrija el ponche.
          </p>
        </section>
      )}
      {me && prodSummary && (
        <section className="mt-10 space-y-4">
          <h2 className="font-heading text-2xl font-black">Mi producción</h2>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-brand-card p-4">
              <p className="label-caps !text-[0.62rem]">Últimos 14 días</p>
              <p className="font-heading text-3xl font-black tabular-nums">{formatMoney(fromCents(prodSummary.amountCents))}</p>
            </div>
            <div className="rounded-2xl bg-brand-card p-4">
              <p className="label-caps !text-[0.62rem]">Bonos por metas</p>
              <p className="font-heading text-3xl font-black tabular-nums text-brand-yellow">{formatMoney(fromCents(prodSummary.bonusCents))}</p>
              {prodSummary.goalDays > 0 && (
                <p className="text-xs text-brand-muted">
                  Cumpliste {prodSummary.metDays} de {prodSummary.goalDays} días con meta
                </p>
              )}
            </div>
          </div>
          <Card className="rounded-3xl">
            <CardContent className="divide-y divide-brand-line p-0">
              {prodDays.map((r) => {
                const item = prodItems.get(r.itemId);
                return (
                  <div key={`${r.date}-${r.itemId}`} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                    <div>
                      <p className="font-bold first-letter:uppercase">{formatInTz(`${r.date}T12:00:00-04:00`, "EEEE d 'de' MMMM")}</p>
                      <p className="text-sm text-brand-muted">
                        {qty(r.quantity)} {item?.unit} de {item?.name}
                        {r.goal && ` · meta ${qty(r.goal.dailyTargetQty)}`}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-heading text-lg font-black tabular-nums">{formatMoney(fromCents(r.amountCents))}</p>
                      {r.met && <p className="text-xs font-bold text-status-present">+ {formatMoney(fromCents(r.bonusCents))} de bono</p>}
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>
          <p className="text-sm text-brand-muted">Montos estimados antes de descuentos; el pago final está en tus volantes.</p>
        </section>
      )}
      {me && (
        <section className="mt-10 space-y-4">
          <h2 className="font-heading text-2xl font-black">Mis volantes</h2>
          <Card className="rounded-3xl">
            <CardContent className="divide-y divide-brand-line p-0">
              {(slips ?? []).map((sl) => (
                <a
                  key={sl.id}
                  href={`/api/payroll/${sl.run_id}/payslips?empleado=${me.id}`}
                  target="_blank"
                  rel="noopener"
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 transition hover:bg-white/5"
                >
                  <div>
                    <p className="font-bold">
                      {formatDate(sl.run.period_start)} – {formatDate(sl.run.period_end)}
                    </p>
                    <p className="text-sm text-brand-muted">
                      Bruto {formatMoney(Number(sl.gross))} · Descuentos {formatMoney(Number(sl.total_deductions))}
                      {sl.run.status === "paid" ? " · Pagado" : sl.run.pay_date ? ` · Pago el ${formatDate(sl.run.pay_date)}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-heading text-xl font-black tabular-nums text-brand-yellow">{formatMoney(Number(sl.net))}</span>
                    <FileText className="size-5 text-brand-muted" aria-label="Descargar PDF" />
                  </div>
                </a>
              ))}
              {(slips ?? []).length === 0 && <p className="p-6 text-sm text-brand-muted">Aún no tienes volantes. Aparecen cuando se aprueba la nómina.</p>}
            </CardContent>
          </Card>
          {(myLoans ?? []).length > 0 && (
            <div className="grid gap-3 sm:grid-cols-2">
              {myLoans!.map((l) => (
                <div key={l.id} className="rounded-2xl bg-brand-card p-4">
                  <p className="label-caps !text-[0.62rem]">{l.kind === "advance" ? "Avance pendiente" : "Préstamo"}</p>
                  <p className="font-heading text-2xl font-black tabular-nums">{formatMoney(Number(l.balance))}</p>
                  <p className="text-xs text-brand-muted">
                    de {formatMoney(Number(l.principal))} · cuota {formatMoney(Number(l.installment_amount))}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </main>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="label-caps !text-[0.62rem]">{label}</p>
      <p className="font-bold">{value}</p>
    </div>
  );
}
