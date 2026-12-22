import type { Metadata } from "next";
import Link from "next/link";
import { CalendarClock, FileSpreadsheet, FileText, Fingerprint, PackageCheck, Wallet } from "lucide-react";
import { requireStaff } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { buildReport } from "@/lib/reports/build";
import { REPORT_INFO, REPORT_KINDS, formatCell, type ReportKind } from "@/lib/reports/types";
import { addDays, weekStartOf } from "@/lib/engine/time";
import { todayInTz } from "@/lib/format";
import { PageHeader } from "@/components/brand/typography";
import { Field, NativeSelect } from "@/components/forms";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Reportes" };

const ICON: Record<ReportKind, typeof CalendarClock> = { asistencia: CalendarClock, ponches: Fingerprint, produccion: PackageCheck, nomina: Wallet };
const PREVIEW_ROWS = 100;

function quickRanges(today: string) {
  const monday = weekStartOf(today, 1);
  const [y, m] = today.split("-").map(Number);
  const firstOfMonth = `${today.slice(0, 7)}-01`;
  const prevMonthEnd = addDays(firstOfMonth, -1);
  const prevMonthStart = `${prevMonthEnd.slice(0, 7)}-01`;
  const q = m <= 6 ? `${y}-01-01` : `${y}-07-01`;
  return [
    { label: "Esta semana", from: monday, to: today },
    { label: "Semana pasada", from: addDays(monday, -7), to: addDays(monday, -1) },
    { label: "Este mes", from: firstOfMonth, to: today },
    { label: "Mes pasado", from: prevMonthStart, to: prevMonthEnd },
    { label: "Este semestre", from: q, to: today },
  ];
}

export default async function ReportsPage({ searchParams }: PageProps<"/reportes">) {
  const ctx = await requireStaff();
  const sp = await searchParams;
  const str = (v: string | string[] | undefined) => (typeof v === "string" && v ? v : undefined);
  const kinds = REPORT_KINDS.filter((k) => !REPORT_INFO[k].adminOnly || ctx.role === "admin");
  const kind = kinds.find((k) => k === str(sp.tipo)) ?? "asistencia";
  const today = todayInTz();
  const ranges = quickRanges(today);
  const from = str(sp.desde) ?? ranges[0].from;
  const to = str(sp.hasta) ?? ranges[0].to;
  const branchId = str(sp.sucursal);

  const supabase = await createClient();
  let branchesQuery = supabase.from("branches").select("id, name").eq("company_id", ctx.company.id).eq("active", true).order("name");
  if (ctx.branchIds) branchesQuery = branchesQuery.in("id", ctx.branchIds);
  const [{ data: branches }, result] = await Promise.all([branchesQuery, buildReport(ctx, { kind, from, to, branchId })]);

  const qs = (extra: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const all = { tipo: kind, desde: from, hasta: to, sucursal: branchId, ...extra };
    for (const [k, v] of Object.entries(all)) if (v) p.set(k, v);
    return p.toString();
  };

  return (
    <>
      <PageHeader
        badge="REPORTES"
        label="ASISTENCIA · PRODUCCIÓN · NÓMINA"
        title="Tus números"
        pill="en un clic."
        description="Elige el reporte y el período. Puedes verlo aquí y descargarlo en Excel o PDF."
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {kinds.map((k) => {
          const Icon = ICON[k];
          return (
            <Link key={k} href={`/reportes?${qs({ tipo: k })}`} className="group">
              <Card className={cn("h-full rounded-3xl transition", k === kind ? "ring-2 ring-brand-yellow" : "group-hover:bg-brand-card-hover")}>
                <CardContent className="flex gap-4 p-5">
                  <span className={cn("grid size-11 shrink-0 place-items-center rounded-2xl", k === kind ? "bg-brand-yellow text-brand-navy" : "bg-brand-yellow/15 text-brand-yellow")}>
                    <Icon className="size-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="font-bold">{REPORT_INFO[k].label}</p>
                    <p className="mt-1 text-xs text-brand-muted">{REPORT_INFO[k].description}</p>
                  </div>
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>

      <Card className="mt-4 rounded-3xl">
        <CardContent className="space-y-4 p-5">
          <form className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1.4fr_auto]" action="/reportes">
            <input type="hidden" name="tipo" value={kind} />
            <Field label="Desde" htmlFor="r-desde">
              <Input id="r-desde" name="desde" type="date" defaultValue={from} max={today} required />
            </Field>
            <Field label="Hasta" htmlFor="r-hasta">
              <Input id="r-hasta" name="hasta" type="date" defaultValue={to} max={today} required />
            </Field>
            <Field label="Sucursal" htmlFor="r-suc">
              <NativeSelect id="r-suc" name="sucursal" defaultValue={branchId ?? ""}>
                <option value="">{ctx.branchIds ? "Mis sucursales" : "Todas las sucursales"}</option>
                {(branches ?? []).map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Button type="submit" size="lg">
              Ver reporte
            </Button>
          </form>
          <div className="flex flex-wrap gap-2">
            {ranges.map((r) => (
              <Link
                key={r.label}
                href={`/reportes?${qs({ desde: r.from, hasta: r.to })}`}
                className={cn(
                  "rounded-full px-3 py-1.5 text-xs font-bold transition",
                  r.from === from && r.to === to ? "bg-brand-yellow text-brand-navy" : "bg-white/5 text-brand-muted hover:text-white",
                )}
              >
                {r.label}
              </Link>
            ))}
          </div>
        </CardContent>
      </Card>

      {!result.ok ? (
        <p className="mt-4 rounded-2xl bg-status-absent/10 p-4 text-sm font-bold text-status-absent">{result.error}</p>
      ) : (
        <section className="mt-6 space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-heading text-xl font-black">{result.report.title}</h2>
              <p className="text-sm text-brand-muted">
                {result.report.subtitle} · {result.report.rows.length} fila(s)
              </p>
            </div>
            <div className="flex gap-2">
              <Button asChild variant="secondary">
                <a href={`/api/reportes?${qs({ formato: "xlsx" })}`}>
                  <FileSpreadsheet /> Excel
                </a>
              </Button>
              <Button asChild variant="secondary">
                <a href={`/api/reportes?${qs({ formato: "pdf" })}`} target="_blank" rel="noopener">
                  <FileText /> PDF
                </a>
              </Button>
            </div>
          </div>
          <Card className="overflow-hidden rounded-3xl">
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    {result.report.columns.map((c) => (
                      <TableHead key={c.key} className={cn("whitespace-nowrap", c.kind !== "text" && "text-right")}>
                        {c.label}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {result.report.rows.slice(0, PREVIEW_ROWS).map((r, i) => (
                    <TableRow key={i}>
                      {result.report.columns.map((c) => (
                        <TableCell key={c.key} className={cn("whitespace-nowrap", c.kind !== "text" && "text-right tabular-nums", c.key === "employee" && "font-bold")}>
                          {formatCell(c.kind, r[c.key] ?? null)}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))}
                  {result.report.totals && (
                    <TableRow className="bg-brand-yellow/10 font-black hover:bg-brand-yellow/10">
                      {result.report.columns.map((c) => (
                        <TableCell key={c.key} className={cn("whitespace-nowrap", c.kind !== "text" && "text-right tabular-nums")}>
                          {result.report.totals![c.key] === undefined ? "" : formatCell(c.kind, result.report.totals![c.key])}
                        </TableCell>
                      ))}
                    </TableRow>
                  )}
                  {result.report.rows.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={result.report.columns.length} className="py-10 text-center text-brand-muted">
                        No hay datos para este período.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
          {result.report.rows.length > PREVIEW_ROWS && (
            <p className="text-sm text-brand-muted">
              Mostrando las primeras {PREVIEW_ROWS} filas (los totales incluyen todas). Descarga el Excel o el PDF para verlas completas.
            </p>
          )}
          {result.report.truncated && <p className="text-sm font-bold text-status-late">El reporte tiene demasiadas filas y se recortó. Usa un período más corto.</p>}
          <p className="text-xs text-brand-muted">Las horas se muestran como horas:minutos. En el Excel van en horas decimales para que puedas sumarlas.</p>
        </section>
      )}
    </>
  );
}
