import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireStaff } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/brand/typography";
import { EnrollWizard } from "@/components/face/enroll-wizard";

export const metadata: Metadata = { title: "Enrolar rostro" };

export default async function EnrollPage({ params }: PageProps<"/empleados/[id]/enrolar">) {
  const ctx = await requireStaff();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();

  const [{ data: employee }, { data: bio }, { data: texts }] = await Promise.all([
    supabase.from("employees").select("id, first_name, last_name, status").eq("id", id).eq("company_id", ctx.company.id).maybeSingle(),
    supabase.rpc("employee_biometric_status", { p_employee_ids: [id] }),
    supabase
      .from("consent_texts")
      .select("id, body, version, company_id")
      .eq("active", true)
      .or(`company_id.is.null,company_id.eq.${ctx.company.id}`)
      .order("version", { ascending: false }),
  ]);
  if (!employee || employee.status !== "active") notFound();
  // El texto propio de la empresa tiene prioridad sobre el general
  const consent = (texts ?? []).find((t) => t.company_id) ?? (texts ?? [])[0];
  if (!consent) throw new Error("No hay texto de consentimiento configurado");
  const name = `${employee.first_name} ${employee.last_name}`;

  return (
    <>
      <Link href={`/empleados/${id}`} className="mb-6 inline-flex items-center gap-1.5 text-sm font-bold text-brand-label hover:underline">
        <ArrowLeft className="size-4" /> {name}
      </Link>
      <PageHeader badge="ROSTRO" label="ENROLAMIENTO" title="Registra" pill="su rostro." description="Se toman de 3 a 5 muestras desde distintos ángulos. No se guardan fotos, solo vectores numéricos." />
      <EnrollWizard
        employeeId={id}
        employeeName={name}
        hasConsent={!!bio?.[0]?.has_consent}
        consent={{ id: consent.id, body: consent.body, version: consent.version }}
      />
    </>
  );
}
