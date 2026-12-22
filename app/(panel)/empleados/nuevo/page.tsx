import type { Metadata } from "next";
import { requireStaff } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { getEmployeeFormOptions } from "@/lib/data/employees";
import { PageHeader } from "@/components/brand/typography";
import { Card, CardContent } from "@/components/ui/card";
import { EmployeeForm } from "@/components/employees/employee-form";

export const metadata: Metadata = { title: "Nuevo empleado" };

export default async function NewEmployeePage() {
  const ctx = await requireStaff();
  const supabase = await createClient();
  const [options, { data: code }] = await Promise.all([
    getEmployeeFormOptions(ctx),
    supabase.rpc("next_employee_code", { p_company: ctx.company.id }),
  ]);
  return (
    <>
      <PageHeader
        badge="NUEVO"
        label="EMPLEADO"
        title="Registra"
        pill="un empleado."
        description="Después de guardar podrás subir su foto, asignar su PIN de kiosco y enrolar su rostro."
      />
      <Card className="max-w-3xl rounded-3xl">
        <CardContent className="p-6 sm:p-8">
          <EmployeeForm defaultCode={code ?? "E0001"} options={options} />
        </CardContent>
      </Card>
    </>
  );
}
