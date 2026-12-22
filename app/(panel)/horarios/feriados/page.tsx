import Link from "next/link";
import { AlertTriangle, ChevronLeft, ChevronRight } from "lucide-react";
import { requireStaff } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatInTz, todayInTz } from "@/lib/format";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/brand/status";
import { HolidayActions, NewHolidayDialog } from "./holiday-dialogs";

export default async function HolidaysPage({ searchParams }: PageProps<"/horarios/feriados">) {
  const ctx = await requireStaff();
  const isAdmin = ctx.role === "admin";
  const today = todayInTz();
  const { anio } = await searchParams;
  const year = typeof anio === "string" && /^20\d{2}$/.test(anio) ? Number(anio) : Number(today.slice(0, 4));
  const supabase = await createClient();
  const { data } = await supabase
    .from("holidays")
    .select("id, company_id, date, name, surcharge_pct, moved_from, verified")
    .or(`company_id.is.null,company_id.eq.${ctx.company.id}`)
    .gte("date", `${year}-01-01`)
    .lte("date", `${year}-12-31`)
    .order("date");

  const holidays = data ?? [];
  const companyDates = new Set(holidays.filter((h) => h.company_id).map((h) => h.date));
  const unverified = holidays.some((h) => !h.company_id && !h.verified);
  const pretty = (d: string) => formatInTz(`${d}T12:00:00-04:00`, "EEEE d 'de' MMMM");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button asChild variant="outline" size="icon" aria-label="Año anterior">
            <Link href={`/horarios/feriados?anio=${year - 1}`}>
              <ChevronLeft />
            </Link>
          </Button>
          <span className="w-20 text-center font-heading text-2xl font-black">{year}</span>
          <Button asChild variant="outline" size="icon" aria-label="Año siguiente">
            <Link href={`/horarios/feriados?anio=${year + 1}`}>
              <ChevronRight />
            </Link>
          </Button>
        </div>
        {isAdmin && <NewHolidayDialog defaultDate={year === Number(today.slice(0, 4)) ? today : `${year}-01-01`} />}
      </div>

      {unverified && (
        <p className="flex items-start gap-2 rounded-2xl bg-status-late/10 p-4 text-sm text-status-late">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span>
            Los feriados nacionales vienen precargados con los traslados de la Ley 139-97, pero <b>confírmalos con el calendario oficial del Ministerio de Trabajo</b>: el gobierno a veces decide traslados distintos. Si uno cambia, agrega un feriado de la empresa en la fecha correcta.
          </span>
        </p>
      )}

      <Card className="overflow-hidden rounded-3xl p-0">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-brand-line text-left">
              <th className="label-caps px-4 py-3 !text-[0.68rem]">Fecha</th>
              <th className="label-caps px-2 py-3 !text-[0.68rem]">Feriado</th>
              <th className="label-caps hidden px-2 py-3 !text-[0.68rem] md:table-cell">Tipo</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {holidays.map((h) => {
              const overridden = !h.company_id && companyDates.has(h.date);
              const passed = h.date < today;
              return (
                <tr key={h.id} className={`border-b border-brand-line/60 last:border-0 ${overridden || passed ? "opacity-55" : ""}`}>
                  <td className="px-4 py-3 font-bold first-letter:uppercase">{pretty(h.date)}</td>
                  <td className="px-2 py-3">
                    <p className="font-semibold">{h.name}</p>
                    {h.moved_from && <p className="text-xs text-brand-muted">Trasladado del {formatInTz(`${h.moved_from}T12:00:00-04:00`, "EEEE d 'de' MMMM")}</p>}
                    {overridden && <p className="text-xs text-brand-muted">Reemplazado por un feriado de la empresa</p>}
                  </td>
                  <td className="hidden px-2 py-3 md:table-cell">
                    <div className="flex flex-wrap gap-1.5">
                      {h.company_id ? <Chip tone="good">Empresa</Chip> : <Chip tone="info">Nacional</Chip>}
                      {h.surcharge_pct !== null && <Chip>{h.surcharge_pct} % de recargo</Chip>}
                    </div>
                  </td>
                  <td className="px-4 py-3">{isAdmin && h.company_id && <HolidayActions holiday={h} />}</td>
                </tr>
              );
            })}
            {holidays.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-brand-muted">
                  No hay feriados cargados para {year}.{isAdmin ? " Puedes agregarlos como feriados de la empresa." : ""}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
