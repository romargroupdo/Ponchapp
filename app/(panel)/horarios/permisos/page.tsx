import Link from "next/link";
import { CalendarOff } from "lucide-react";
import { requireStaff } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatDate, todayInTz } from "@/lib/format";
import { LEAVE_TYPE_LABEL } from "@/lib/schedules";
import { addDays } from "@/lib/engine/time";
import { Card, CardContent } from "@/components/ui/card";
import { Chip } from "@/components/brand/status";
import { cn } from "@/lib/utils";
import { LeaveActions, NewLeaveDialog } from "./leave-dialogs";

export default async function LeavesPage({ searchParams }: PageProps<"/horarios/permisos">) {
  const ctx = await requireStaff();
  const { ver } = await searchParams;
  const past = ver === "pasados";
  const supabase = await createClient();
  const today = todayInTz();

  let query = supabase
    .from("leaves")
    .select("id, employee_id, type, start_date, end_date, paid, note, employee:employees(first_name, last_name, code)")
    .eq("company_id", ctx.company.id);
  query = past
    ? query.lt("end_date", today).gte("end_date", addDays(today, -365)).order("start_date", { ascending: false })
    : query.gte("end_date", today).order("start_date");

  const [{ data: leaves }, { data: employees }] = await Promise.all([
    query.limit(300),
    supabase.from("employees").select("id, first_name, last_name").eq("company_id", ctx.company.id).eq("status", "active").order("first_name"),
  ]);
  const empOptions = (employees ?? []).map((e) => ({ id: e.id, name: `${e.first_name} ${e.last_name}` }));
  const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000) + 1;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          {[
            { href: "/horarios/permisos", label: "Vigentes y próximos", active: !past },
            { href: "/horarios/permisos?ver=pasados", label: "Pasados", active: past },
          ].map((t) => (
            <Link
              key={t.href}
              href={t.href}
              className={cn(
                "rounded-full px-4 py-2 text-sm font-bold transition",
                t.active ? "bg-brand-yellow text-brand-navy" : "bg-brand-card text-brand-muted hover:text-white",
              )}
            >
              {t.label}
            </Link>
          ))}
        </div>
        <NewLeaveDialog employees={empOptions} today={today} />
      </div>

      {(leaves ?? []).length === 0 ? (
        <Card className="rounded-3xl">
          <CardContent className="flex flex-col items-center gap-3 p-10 text-center">
            <CalendarOff className="size-10 text-brand-label" />
            <p className="font-bold">{past ? "No hay permisos pasados en el último año" : "No hay permisos vigentes ni próximos"}</p>
            <p className="text-sm text-brand-muted">Registra vacaciones, licencias médicas y permisos para que esos días no cuenten como ausencias.</p>
          </CardContent>
        </Card>
      ) : (
        <Card className="overflow-hidden rounded-3xl p-0">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-brand-line text-left">
                <th className="label-caps px-4 py-3 !text-[0.68rem]">Empleado</th>
                <th className="label-caps px-2 py-3 !text-[0.68rem]">Tipo</th>
                <th className="label-caps px-2 py-3 !text-[0.68rem]">Fechas</th>
                <th className="label-caps hidden px-2 py-3 !text-[0.68rem] lg:table-cell">Nota</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {(leaves ?? []).map((l) => {
                const current = l.start_date <= today && l.end_date >= today;
                return (
                  <tr key={l.id} className="border-b border-brand-line/60 last:border-0">
                    <td className="px-4 py-3">
                      <p className="font-bold">
                        {l.employee?.first_name} {l.employee?.last_name}
                      </p>
                      <p className="text-xs text-brand-muted">{l.employee?.code}</p>
                    </td>
                    <td className="px-2 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        <Chip tone="info">{LEAVE_TYPE_LABEL[l.type] ?? l.type}</Chip>
                        {!l.paid && <Chip>Sin sueldo</Chip>}
                        {current && <Chip tone="good">En curso</Chip>}
                      </div>
                    </td>
                    <td className="px-2 py-3">
                      <p className="font-semibold">
                        {l.start_date === l.end_date ? formatDate(l.start_date) : `${formatDate(l.start_date)} – ${formatDate(l.end_date)}`}
                      </p>
                      <p className="text-xs text-brand-muted">
                        {days(l.start_date, l.end_date)} día{days(l.start_date, l.end_date) === 1 ? "" : "s"}
                      </p>
                    </td>
                    <td className="hidden max-w-72 truncate px-2 py-3 text-brand-muted lg:table-cell">{l.note ?? "—"}</td>
                    <td className="px-4 py-3">
                      <LeaveActions leave={l} employees={empOptions} today={today} />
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
