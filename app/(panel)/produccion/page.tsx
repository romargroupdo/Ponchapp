import Link from "next/link";
import { BarChart3 } from "lucide-react";
import { requireStaff } from "@/lib/auth/session";
import { formatDate, formatMoney, todayInTz } from "@/lib/format";
import { addDays, weekStartOf } from "@/lib/engine/time";
import { fromCents, summarizeByEmployee } from "@/lib/engine/production";
import { loadProduction } from "@/lib/production/data";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const qty = (n: number) => n.toLocaleString("es-DO", { maximumFractionDigits: 2 });
const RANGES = [
  { key: "semana", label: "Esta semana" },
  { key: "anterior", label: "Semana pasada" },
  { key: "30", label: "Últimos 30 días" },
] as const;

export default async function ProductionDashboard({ searchParams }: PageProps<"/produccion">) {
  const ctx = await requireStaff();
  const isAdmin = ctx.role === "admin";
  const { rango } = await searchParams;
  const range = RANGES.find((r) => r.key === rango)?.key ?? "semana";
  const today = todayInTz();
  const monday = weekStartOf(today, 1);
  const [from, to] = range === "semana" ? [monday, today] : range === "anterior" ? [addDays(monday, -7), addDays(monday, -1)] : [addDays(today, -29), today];

  const { results, employees, items } = await loadProduction(ctx, from, to);
  const itemMap = new Map(items.map((i) => [i.id, i]));
  const summaries = [...summarizeByEmployee(results).values()].sort((a, b) => b.amountCents - a.amountCents || b.metDays - a.metDays);

  const totalAmount = summaries.reduce((a, s) => a + s.amountCents, 0);
  const totalBonus = summaries.reduce((a, s) => a + s.bonusCents, 0);
  const goalDays = summaries.reduce((a, s) => a + s.goalDays, 0);
  const metDays = summaries.reduce((a, s) => a + s.metDays, 0);
  const byItem = new Map<string, number>();
  for (const r of results) byItem.set(r.itemId, Math.round(((byItem.get(r.itemId) ?? 0) + r.quantity) * 100) / 100);
  const todays = results.filter((r) => r.date === today && r.goal);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {RANGES.map((r) => (
            <Link
              key={r.key}
              href={r.key === "semana" ? "/produccion" : `/produccion?rango=${r.key}`}
              className={cn("rounded-full px-4 py-2 text-sm font-bold transition", range === r.key ? "bg-brand-yellow text-brand-navy" : "bg-brand-card text-brand-muted hover:text-white")}
            >
              {r.label}
            </Link>
          ))}
        </div>
        <p className="text-sm text-brand-muted">
          {formatDate(from)} – {formatDate(to)}
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[...byItem].slice(0, isAdmin ? 2 : 3).map(([id, q]) => (
          <Card key={id} className="rounded-3xl">
            <CardContent className="p-5">
              <p className="label-caps">{itemMap.get(id)?.name ?? "Producto"}</p>
              <p className="font-heading text-3xl font-black">{qty(q)}</p>
              <p className="text-xs text-brand-muted">{itemMap.get(id)?.unit}</p>
            </CardContent>
          </Card>
        ))}
        {isAdmin && (
          <Card className="rounded-3xl">
            <CardContent className="p-5">
              <p className="label-caps">Producción + bonos</p>
              <p className="font-heading text-3xl font-black text-brand-yellow">{formatMoney(fromCents(totalAmount + totalBonus))}</p>
              <p className="text-xs text-brand-muted">Bonos: {formatMoney(fromCents(totalBonus))}</p>
            </CardContent>
          </Card>
        )}
        <Card className="rounded-3xl">
          <CardContent className="p-5">
            <p className="label-caps">Metas cumplidas</p>
            <p className="font-heading text-3xl font-black text-status-present">
              {metDays}
              <span className="text-lg text-brand-muted"> / {goalDays}</span>
            </p>
            <p className="text-xs text-brand-muted">días con meta</p>
          </CardContent>
        </Card>
      </div>

      {todays.length > 0 && range === "semana" && (
        <section className="space-y-2">
          <h2 className="label-caps">Hoy, contra la meta</h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {todays.map((r) => {
              const pct = Math.min(100, Math.round(r.progress * 100));
              return (
                <Card key={`${r.employeeId}-${r.itemId}`} className="rounded-3xl">
                  <CardContent className="space-y-2 p-4">
                    <div className="flex justify-between gap-2 text-sm">
                      <span className="font-bold">{employees.get(r.employeeId)?.name}</span>
                      <span className="text-brand-muted">{itemMap.get(r.itemId)?.name}</span>
                    </div>
                    <div className="h-3 overflow-hidden rounded-full bg-brand-navy" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                      <div className={cn("h-full rounded-full", r.met ? "bg-status-present" : "bg-brand-yellow")} style={{ width: `${pct}%` }} />
                    </div>
                    <p className="text-xs text-brand-muted">
                      {qty(r.quantity)} de {qty(r.goal!.dailyTargetQty)} {r.met ? "· ¡Meta cumplida!" : `· faltan ${qty(r.goal!.dailyTargetQty - r.quantity)}`}
                    </p>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </section>
      )}

      {summaries.length === 0 ? (
        <Card className="rounded-3xl">
          <CardContent className="flex flex-col items-center gap-3 p-10 text-center">
            <BarChart3 className="size-10 text-brand-label" />
            <p className="font-bold">Sin producción en este período</p>
            <p className="text-sm text-brand-muted">
              <Link href="/produccion/registro" className="font-bold text-brand-yellow underline-offset-4 hover:underline">
                Regístrala
              </Link>{" "}
              o{" "}
              <Link href="/produccion/importar" className="font-bold text-brand-yellow underline-offset-4 hover:underline">
                importa un CSV
              </Link>
              .
            </p>
          </CardContent>
        </Card>
      ) : (
        <section className="space-y-2">
          <h2 className="label-caps">Por empleado</h2>
          <Card className="overflow-x-auto rounded-3xl p-0">
            <table className="w-full min-w-[600px] text-sm">
              <thead>
                <tr className="border-b border-brand-line text-left">
                  <th className="label-caps px-4 py-3 !text-[0.68rem]">Empleado</th>
                  <th className="label-caps px-2 py-3 !text-[0.68rem]">Producido</th>
                  <th className="label-caps px-2 py-3 text-center !text-[0.68rem]">Metas</th>
                  {isAdmin && <th className="label-caps px-2 py-3 text-right !text-[0.68rem]">Producción</th>}
                  {isAdmin && <th className="label-caps px-2 py-3 text-right !text-[0.68rem]">Bonos</th>}
                  {isAdmin && <th className="label-caps px-4 py-3 text-right !text-[0.68rem]">Total</th>}
                </tr>
              </thead>
              <tbody>
                {summaries.map((s) => {
                  const emp = employees.get(s.employeeId);
                  return (
                    <tr key={s.employeeId} className="border-b border-brand-line/60 last:border-0">
                      <td className="px-4 py-3">
                        <p className="font-semibold">{emp?.name}</p>
                        <p className="text-xs text-brand-muted">{emp?.code}</p>
                      </td>
                      <td className="px-2 py-3">
                        {[...s.quantityByItem].map(([id, q]) => (
                          <p key={id}>
                            <b className="tabular-nums">{qty(q)}</b> <span className="text-brand-muted">{itemMap.get(id)?.name}</span>
                          </p>
                        ))}
                      </td>
                      <td className="px-2 py-3 text-center">
                        {s.goalDays ? (
                          <span className={cn("font-bold", s.metDays === s.goalDays ? "text-status-present" : s.metDays ? "text-brand-yellow" : "text-brand-muted")}>
                            {s.metDays}/{s.goalDays}
                          </span>
                        ) : (
                          <span className="text-brand-muted">—</span>
                        )}
                      </td>
                      {isAdmin && <td className="px-2 py-3 text-right tabular-nums">{formatMoney(fromCents(s.amountCents))}</td>}
                      {isAdmin && <td className="px-2 py-3 text-right tabular-nums text-status-present">{s.bonusCents ? formatMoney(fromCents(s.bonusCents)) : "—"}</td>}
                      {isAdmin && <td className="px-4 py-3 text-right font-bold tabular-nums">{formatMoney(fromCents(s.amountCents + s.bonusCents))}</td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>
        </section>
      )}
    </div>
  );
}
