import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import type { AuthContext } from "@/lib/auth/session";
import { signPhotos } from "@/lib/data/employees";
import { periodContaining, type Frequency } from "@/lib/engine/payroll";
import { formatDate, formatMoney, todayInTz } from "@/lib/format";
import { previewPayroll } from "@/lib/payroll/generate";
import { getSettledPeriods, settledOn } from "@/lib/payroll/settled";
import { formatHours } from "@/lib/schedules";
import { Chip } from "@/components/brand/status";
import { EmployeeAvatar } from "@/components/employees/employee-avatar";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const CURRENT: Record<Frequency, string> = { weekly: "Semana en curso", biweekly: "Quincena en curso", monthly: "Mes en curso" };

async function loadCurrent(companyId: string, frequency: Frequency, from: string, today: string) {
  try {
    const settled = await getSettledPeriods(companyId, from, today);
    const computed = await previewPayroll({ companyId, from, to: today, frequency, skipDay: (id, date) => settledOn(settled.get(id), date) !== null });
    const photos = await signPhotos(computed.map((r) => r.emp.photo_path));
    return computed
      .map(({ emp, workedMin, lunchMin, minutes, rate, payType, result }) => {
        // Si hoy ya entró en una nómina, no hay nada nuevo: tampoco se repiten sus conceptos fijos ni sus cuotas
        const closed = settledOn(settled.get(emp.id), today)?.status ?? null;
        return {
          id: emp.id,
          firstName: emp.first_name,
          lastName: emp.last_name,
          code: emp.code,
          photoUrl: emp.photo_path ? (photos.get(emp.photo_path) ?? null) : null,
          closed,
          noRate: !closed && payType !== "piece" && rate === 0 && (workedMin > 0 || minutes.paidLeave > 0),
          worked: closed ? 0 : workedMin,
          lunch: closed ? 0 : lunchMin,
          gross: closed ? 0 : result.grossCents,
          deductions: closed ? 0 : result.totalDeductionCents,
          net: closed ? 0 : result.netCents,
        };
      })
      .sort((a, b) => `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`, "es"));
  } catch (e) {
    console.error("No se pudo calcular la nómina en curso", e);
    return null;
  }
}

/** Lo que lleva ganado cada empleado en el período en curso. Solo para administradores (muestra montos). */
export async function CurrentPayroll({ ctx, frequency, punchLunch }: { ctx: AuthContext; frequency: Frequency; punchLunch: boolean }) {
  const today = todayInTz();
  const { start, end } = periodContaining(today, frequency);
  const rows = await loadCurrent(ctx.company.id, frequency, start, today);
  if (!rows) return <p className="rounded-2xl bg-status-absent/10 p-4 text-sm text-status-absent">No se pudo calcular la nómina en curso. Recarga la página.</p>;
  if (rows.length === 0) return null;

  const total = (k: "worked" | "lunch" | "gross" | "deductions" | "net") => rows.reduce((a, r) => a + r[k], 0);
  const money = (cents: number) => (cents ? formatMoney(cents / 100) : "—");
  const showLunch = punchLunch || total("lunch") > 0;
  const noRate = rows.filter((r) => r.noRate).length;

  return (
    <Card className="rounded-3xl">
      <CardContent className="space-y-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="label-caps">{CURRENT[frequency]}</p>
            <h2 className="font-heading text-2xl font-black">Nómina hasta hoy</h2>
            <p className="text-sm text-brand-muted">
              Del {formatDate(start)} al {formatDate(today)}. El período termina el {formatDate(end)}.
            </p>
          </div>
          <div className="sm:text-right">
            <p className="label-caps">Total acumulado</p>
            <p className="font-heading text-3xl font-black text-brand-yellow tabular-nums">{formatMoney(total("net") / 100)}</p>
          </div>
        </div>
        {noRate > 0 && (
          <p className="flex items-start gap-2 rounded-2xl bg-status-late/10 p-3 text-sm text-status-late">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            {noRate === 1 ? "Hay 1 empleado con horas pero sin tarifa" : `Hay ${noRate} empleados con horas pero sin tarifa`}: su pago sale en cero. Ponles la tarifa por hora en su ficha.
          </p>
        )}
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Empleado</TableHead>
              <TableHead className="text-right">Horas</TableHead>
              {showLunch && <TableHead className="hidden text-right md:table-cell">Almuerzo</TableHead>}
              <TableHead className="hidden text-right md:table-cell">Bruto</TableHead>
              <TableHead className="hidden text-right md:table-cell">Descuentos</TableHead>
              <TableHead className="text-right">Neto</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell>
                  <Link href={`/empleados/${r.id}`} className="flex items-center gap-3">
                    <span className="hidden sm:block">
                      <EmployeeAvatar url={r.photoUrl} firstName={r.firstName} lastName={r.lastName} size="sm" />
                    </span>
                    <span>
                      <span className="block font-bold">
                        {r.firstName} {r.lastName}
                      </span>
                      <span className="text-xs text-brand-muted">{r.code}</span>
                    </span>
                  </Link>
                </TableCell>
                <TableCell className="text-right font-bold tabular-nums">{formatHours(r.worked)}</TableCell>
                {showLunch && <TableCell className="hidden text-right text-brand-muted tabular-nums md:table-cell">{formatHours(r.lunch)}</TableCell>}
                <TableCell className="hidden text-right tabular-nums md:table-cell">{money(r.gross)}</TableCell>
                <TableCell className="hidden text-right text-brand-muted tabular-nums md:table-cell">{money(r.deductions)}</TableCell>
                <TableCell className="text-right font-bold tabular-nums">
                  {r.closed ? <Chip tone={r.closed === "paid" ? "good" : "warn"}>{r.closed === "paid" ? "Pagado" : "Por pagar"}</Chip> : r.noRate ? <Chip tone="warn">Sin tarifa</Chip> : money(r.net)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableCell className="font-bold">Total</TableCell>
              <TableCell className="text-right font-bold tabular-nums">{formatHours(total("worked"))}</TableCell>
              {showLunch && <TableCell className="hidden text-right tabular-nums md:table-cell">{formatHours(total("lunch"))}</TableCell>}
              <TableCell className="hidden text-right font-bold tabular-nums md:table-cell">{money(total("gross"))}</TableCell>
              <TableCell className="hidden text-right tabular-nums md:table-cell">{money(total("deductions"))}</TableCell>
              <TableCell className="text-right font-bold text-brand-yellow tabular-nums">{money(total("net"))}</TableCell>
            </TableRow>
          </TableFooter>
        </Table>
        <p className="text-xs text-brand-muted">
          Es un cálculo en vivo: no crea una nómina ni incluye ajustes manuales, y los descuentos pueden cambiar al cerrar el período. No cuenta los días que ya están en una nómina aprobada o pagada.
        </p>
      </CardContent>
    </Card>
  );
}
