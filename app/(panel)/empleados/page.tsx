import type { Metadata } from "next";
import Link from "next/link";
import { ScanFace, UserPlus } from "lucide-react";
import { requireStaff } from "@/lib/auth/session";
import { getEmployeeFormOptions, listEmployees } from "@/lib/data/employees";
import { PageHeader } from "@/components/brand/typography";
import { Chip } from "@/components/brand/status";
import { EmployeeAvatar } from "@/components/employees/employee-avatar";
import { NativeSelect } from "@/components/forms";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getPeriodHours } from "@/lib/data/period-hours";
import { formatCedula, formatDate } from "@/lib/format";
import { formatHours } from "@/lib/schedules";

export const metadata: Metadata = { title: "Empleados" };

export default async function EmployeesPage({ searchParams }: PageProps<"/empleados">) {
  const ctx = await requireStaff();
  const sp = await searchParams;
  const str = (v: string | string[] | undefined) => (typeof v === "string" && v ? v : undefined);
  const status = (str(sp.estado) as "active" | "inactive" | "all" | undefined) ?? "active";
  const [employees, options] = await Promise.all([
    listEmployees(ctx, { q: str(sp.q), branch: str(sp.sucursal), status }),
    getEmployeeFormOptions(ctx),
  ]);
  const hours = await getPeriodHours(ctx, employees.map((e) => e.id));

  return (
    <>
      <PageHeader
        badge="EQUIPO"
        label="EMPLEADOS"
        title="Tu gente,"
        pill="en orden."
        actions={
          <Button asChild size="lg">
            <Link href="/empleados/nuevo">
              <UserPlus /> Nuevo empleado
            </Link>
          </Button>
        }
      />

      <form className="mb-4 grid gap-2 sm:grid-cols-[1fr_220px_160px_auto]">
        <Input name="q" placeholder="Buscar por nombre, código o cédula" defaultValue={str(sp.q)} className="h-10" />
        <NativeSelect name="sucursal" defaultValue={str(sp.sucursal) ?? ""}>
          <option value="">Todas las sucursales</option>
          {options.branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect name="estado" defaultValue={status}>
          <option value="active">Activos</option>
          <option value="inactive">Inactivos</option>
          <option value="all">Todos</option>
        </NativeSelect>
        <Button type="submit" variant="secondary" className="h-10">
          Filtrar
        </Button>
      </form>

      <p className="mb-3 text-sm text-brand-muted">
        Horas acumuladas en {hours.periodLabel}: del {formatDate(hours.from)} al {formatDate(hours.to)}. Lo que ya se pagó en una nómina no se cuenta.
      </p>

      <Card className="rounded-3xl">
        <CardContent className="p-2 sm:p-4">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Empleado</TableHead>
                <TableHead className="hidden md:table-cell">Cédula</TableHead>
                <TableHead className="hidden lg:table-cell">Sucursal</TableHead>
                <TableHead className="hidden xl:table-cell">Puesto</TableHead>
                <TableHead className="text-right">Horas</TableHead>
                {hours.showLunch && <TableHead className="text-right">Almuerzo</TableHead>}
                <TableHead className="hidden sm:table-cell">Rostro</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {employees.map((e) => {
                const enrolled = (e.biometric?.samples ?? 0) >= 3;
                return (
                  <TableRow key={e.id} className="cursor-pointer">
                    <TableCell>
                      <Link href={`/empleados/${e.id}`} className="flex items-center gap-3">
                        <EmployeeAvatar url={e.photoUrl} firstName={e.first_name} lastName={e.last_name} size="sm" />
                        <span>
                          <span className="block font-bold">
                            {e.first_name} {e.last_name}
                          </span>
                          <span className="text-xs text-brand-muted">
                            {e.code}
                            {e.status === "inactive" && " · Inactivo"}
                          </span>
                        </span>
                      </Link>
                    </TableCell>
                    <TableCell className="hidden font-mono text-sm md:table-cell">{formatCedula(e.cedula)}</TableCell>
                    <TableCell className="hidden max-w-40 truncate text-brand-muted lg:table-cell">{e.branch?.name}</TableCell>
                    <TableCell className="hidden text-brand-muted xl:table-cell">{e.position?.name ?? "—"}</TableCell>
                    <TableCell className="text-right font-bold whitespace-nowrap tabular-nums">{formatHours(hours.byEmployee.get(e.id)?.worked)}</TableCell>
                    {hours.showLunch && (
                      <TableCell className="text-right whitespace-nowrap text-brand-muted tabular-nums">
                        {formatHours(hours.byEmployee.get(e.id)?.lunch)}
                      </TableCell>
                    )}
                    <TableCell className="hidden sm:table-cell">
                      {enrolled ? (
                        <Chip tone="good">
                          <ScanFace className="size-3.5" /> Enrolado
                        </Chip>
                      ) : (
                        <Chip tone="warn">Pendiente</Chip>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
              {employees.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="py-10 text-center text-brand-muted">
                    No hay empleados con esos filtros.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </>
  );
}
