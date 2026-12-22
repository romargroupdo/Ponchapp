import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ScanFace, ShieldCheck } from "lucide-react";
import { requireStaff } from "@/lib/auth/session";
import { getEmployee, getEmployeeFormOptions } from "@/lib/data/employees";
import { BadgeLabel } from "@/components/brand/typography";
import { Chip } from "@/components/brand/status";
import { EmployeeAvatar } from "@/components/employees/employee-avatar";
import { EmployeeForm } from "@/components/employees/employee-form";
import { CompensationForm } from "@/components/employees/compensation-form";
import { PinForm } from "@/components/employees/pin-form";
import { PhotoUploader } from "@/components/employees/photo-uploader";
import { DeleteBiometricsDialog } from "@/components/employees/delete-biometrics-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCedula, formatDate, formatInTz } from "@/lib/format";

export const metadata: Metadata = { title: "Empleado" };

export default async function EmployeePage({ params, searchParams }: PageProps<"/empleados/[id]">) {
  const ctx = await requireStaff();
  const { id } = await params;
  const { nuevo } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [data, options] = await Promise.all([getEmployee(ctx, id), getEmployeeFormOptions(ctx)]);
  if (!data) notFound();
  const { employee: e, photoUrl, biometric, compensation } = data;
  const enrolled = (biometric?.samples ?? 0) >= 3;

  return (
    <>
      <Link href="/empleados" className="mb-6 inline-flex items-center gap-1.5 text-sm font-bold text-brand-label hover:underline">
        <ArrowLeft className="size-4" /> Empleados
      </Link>

      <div className="mb-8 flex flex-col gap-6 sm:flex-row sm:items-center">
        <EmployeeAvatar url={photoUrl} firstName={e.first_name} lastName={e.last_name} size="xl" />
        <div className="space-y-2">
          <BadgeLabel badge={e.code}>{e.position?.name ?? "EMPLEADO"}</BadgeLabel>
          <h1 className="title-heavy text-3xl sm:text-5xl">
            {e.first_name} <span className="title-pill">{e.last_name}</span>
          </h1>
          <p className="text-brand-muted">
            {formatCedula(e.cedula)} · {e.branch?.name} · Desde {formatDate(e.hire_date)}
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <Chip tone={e.status === "active" ? "good" : "neutral"}>{e.status === "active" ? "Activo" : "Inactivo"}</Chip>
            <Chip tone={enrolled ? "good" : "warn"}>{enrolled ? "Rostro enrolado" : "Rostro pendiente"}</Chip>
            <Chip tone={biometric?.has_pin ? "good" : "warn"}>{biometric?.has_pin ? "PIN asignado" : "Sin PIN"}</Chip>
            <PhotoUploader employeeId={e.id} />
          </div>
        </div>
      </div>

      {nuevo && !enrolled && (
        <Card className="mb-6 rounded-3xl border-brand-yellow/50 bg-brand-yellow/10">
          <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center">
            <p className="flex-1 font-bold">Empleado registrado. Siguiente paso: enrolar su rostro para que pueda ponchar.</p>
            <Button asChild>
              <Link href={`/empleados/${e.id}/enrolar`}>
                <ScanFace /> Enrolar ahora
              </Link>
            </Button>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          <Card className="rounded-3xl">
            <CardHeader>
              <CardTitle className="font-heading text-xl font-black">Datos generales</CardTitle>
            </CardHeader>
            <CardContent>
              <EmployeeForm employee={e} options={options} />
            </CardContent>
          </Card>

          {ctx.role === "admin" && (
            <Card className="rounded-3xl">
              <CardHeader>
                <CardTitle className="font-heading text-xl font-black">Pago y banco</CardTitle>
              </CardHeader>
              <CardContent>
                <CompensationForm employeeId={e.id} compensation={compensation} banks={options.banks} />
              </CardContent>
            </Card>
          )}
        </div>

        <div className="space-y-6">
          <Card className="rounded-3xl">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 font-heading text-xl font-black">
                <ScanFace className="text-brand-yellow" /> Reconocimiento facial
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {enrolled ? (
                <p className="text-sm text-brand-muted">
                  {biometric!.samples} muestras guardadas (solo vectores, sin fotos)
                  {biometric!.enrolled_at && ` · ${formatInTz(biometric!.enrolled_at, "d MMM yyyy")}`}.
                </p>
              ) : (
                <p className="text-sm text-brand-muted">Aún no tiene rostro enrolado.</p>
              )}
              <p className="flex items-center gap-2 text-sm">
                <ShieldCheck className={biometric?.has_consent ? "size-4 text-status-present" : "size-4 text-brand-muted"} />
                {biometric?.has_consent ? "Consentimiento biométrico aceptado" : "Sin consentimiento vigente"}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button asChild size="lg" disabled={e.status !== "active"}>
                  <Link href={`/empleados/${e.id}/enrolar`}>
                    <ScanFace /> {enrolled ? "Volver a enrolar" : "Enrolar rostro"}
                  </Link>
                </Button>
                {(enrolled || biometric?.has_consent) && <DeleteBiometricsDialog employeeId={e.id} />}
              </div>
            </CardContent>
          </Card>

          <Card className="rounded-3xl">
            <CardHeader>
              <CardTitle className="font-heading text-xl font-black">PIN de kiosco</CardTitle>
            </CardHeader>
            <CardContent>
              <PinForm employeeId={e.id} hasPin={!!biometric?.has_pin} />
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
