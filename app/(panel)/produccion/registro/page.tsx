import { ClipboardList, Lock } from "lucide-react";
import { requireStaff } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatMoney, todayInTz } from "@/lib/format";
import { addDays } from "@/lib/engine/time";
import { PRODUCTION_MAX_BACK_DAYS } from "@/lib/production/csv";
import { Card, CardContent } from "@/components/ui/card";
import { Chip } from "@/components/brand/status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/forms";
import { EntryActions, NewEntryDialog } from "./entry-dialogs";

const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
const isUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);
const qty = (n: number) => n.toLocaleString("es-DO", { maximumFractionDigits: 2 });
const LIMIT = 500;

export default async function EntriesPage({ searchParams }: PageProps<"/produccion/registro">) {
  const ctx = await requireStaff();
  const isAdmin = ctx.role === "admin";
  const sp = await searchParams;
  const today = todayInTz();
  const to = isDate(sp.hasta) && sp.hasta <= today ? sp.hasta : today;
  const from = isDate(sp.desde) && sp.desde <= to ? sp.desde : addDays(to, -6);
  const empId = isUuid(sp.empleado) ? sp.empleado : "";
  const itemId = isUuid(sp.producto) ? sp.producto : "";

  const supabase = await createClient();
  let q = supabase
    .from("production_entries")
    .select("id, employee_id, item_id, work_date, quantity, amount, rate_snapshot, source, note, locked, employee:employees(first_name, last_name, code), item:production_items(name, unit)", { count: "exact" })
    .eq("company_id", ctx.company.id)
    .gte("work_date", from)
    .lte("work_date", to)
    .order("work_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(LIMIT);
  if (empId) q = q.eq("employee_id", empId);
  if (itemId) q = q.eq("item_id", itemId);

  const [{ data: rows, count }, { data: employees }, { data: items }] = await Promise.all([
    q,
    supabase.from("employees").select("id, first_name, last_name").eq("company_id", ctx.company.id).eq("status", "active").order("first_name"),
    supabase.from("production_items").select("id, name, unit, active").eq("company_id", ctx.company.id).order("name"),
  ]);
  const lists = {
    employees: (employees ?? []).map((e) => ({ id: e.id, name: `${e.first_name} ${e.last_name}` })),
    items: (items ?? []).filter((i) => i.active),
    today,
    minDate: addDays(today, -PRODUCTION_MAX_BACK_DAYS),
  };
  const entries = rows ?? [];
  const totalAmount = entries.reduce((a, r) => a + Number(r.amount), 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <form className="flex flex-wrap items-end gap-2">
          <label className="space-y-1">
            <span className="label-caps block !text-[0.65rem]">Desde</span>
            <Input type="date" name="desde" defaultValue={from} max={today} className="w-40" />
          </label>
          <label className="space-y-1">
            <span className="label-caps block !text-[0.65rem]">Hasta</span>
            <Input type="date" name="hasta" defaultValue={to} max={today} className="w-40" />
          </label>
          <label className="space-y-1">
            <span className="label-caps block !text-[0.65rem]">Empleado</span>
            <NativeSelect name="empleado" defaultValue={empId} className="w-48">
              <option value="">Todos</option>
              {lists.employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </NativeSelect>
          </label>
          <label className="space-y-1">
            <span className="label-caps block !text-[0.65rem]">Producto</span>
            <NativeSelect name="producto" defaultValue={itemId} className="w-44">
              <option value="">Todos</option>
              {(items ?? []).map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
            </NativeSelect>
          </label>
          <Button type="submit" variant="secondary">
            Filtrar
          </Button>
        </form>
        <NewEntryDialog lists={lists} />
      </div>

      {entries.length === 0 ? (
        <Card className="rounded-3xl">
          <CardContent className="flex flex-col items-center gap-3 p-10 text-center">
            <ClipboardList className="size-10 text-brand-label" />
            <p className="font-bold">No hay producción en estas fechas</p>
            <p className="text-sm text-brand-muted">Regístrala a mano o impórtala desde un archivo CSV.</p>
          </CardContent>
        </Card>
      ) : (
        <Card className="overflow-x-auto rounded-3xl p-0">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-brand-line text-left">
                <th className="label-caps px-4 py-3 !text-[0.68rem]">Fecha</th>
                <th className="label-caps px-2 py-3 !text-[0.68rem]">Empleado</th>
                <th className="label-caps px-2 py-3 !text-[0.68rem]">Producto</th>
                <th className="label-caps px-2 py-3 text-right !text-[0.68rem]">Cantidad</th>
                {isAdmin && <th className="label-caps px-2 py-3 text-right !text-[0.68rem]">Monto</th>}
                <th className="label-caps hidden px-2 py-3 !text-[0.68rem] lg:table-cell">Origen</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {entries.map((r) => {
                const name = r.employee ? `${r.employee.first_name} ${r.employee.last_name}` : "—";
                return (
                  <tr key={r.id} className="border-b border-brand-line/60 last:border-0">
                    <td className="whitespace-nowrap px-4 py-2.5 font-semibold">{formatDate(r.work_date)}</td>
                    <td className="px-2 py-2.5">
                      <p className="font-semibold">{name}</p>
                      {r.note && <p className="text-xs text-brand-muted">{r.note}</p>}
                    </td>
                    <td className="px-2 py-2.5">{r.item?.name}</td>
                    <td className="whitespace-nowrap px-2 py-2.5 text-right font-bold tabular-nums">
                      {qty(Number(r.quantity))} <span className="font-normal text-brand-muted">{r.item?.unit}</span>
                    </td>
                    {isAdmin && (
                      <td className="whitespace-nowrap px-2 py-2.5 text-right tabular-nums" title={`${formatMoney(Number(r.rate_snapshot))} por unidad`}>
                        {formatMoney(Number(r.amount))}
                      </td>
                    )}
                    <td className="hidden px-2 py-2.5 lg:table-cell">
                      <Chip tone={r.source === "csv" ? "info" : "neutral"}>{r.source === "csv" ? "CSV" : "Manual"}</Chip>
                    </td>
                    <td className="px-4 py-2.5">
                      {r.locked ? (
                        <span className="flex justify-end text-brand-muted" title="Incluido en una nómina aprobada">
                          <Lock className="size-4" />
                        </span>
                      ) : (
                        <EntryActions
                          entry={{ id: r.id, employee_id: r.employee_id, item_id: r.item_id, work_date: r.work_date, quantity: Number(r.quantity), note: r.note }}
                          lists={lists}
                          label={`la producción de ${name} del ${formatDate(r.work_date)}`}
                        />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="flex flex-wrap justify-between gap-2 border-t border-brand-line px-4 py-3 text-sm text-brand-muted">
            <span>
              {count ?? entries.length} registro{(count ?? entries.length) === 1 ? "" : "s"}
              {(count ?? 0) > LIMIT && ` (se muestran los ${LIMIT} más recientes; acota las fechas)`}
            </span>
            {isAdmin && (count ?? 0) <= LIMIT && (
              <span>
                Total: <b className="text-white">{formatMoney(totalAmount)}</b>
              </span>
            )}
          </div>
        </Card>
      )}
    </div>
  );
}
