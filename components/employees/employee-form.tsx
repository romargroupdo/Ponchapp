"use client";

import { ActionForm, Field, NativeSelect, SubmitButton } from "@/components/forms";
import { Input } from "@/components/ui/input";
import { formatCedula } from "@/lib/format";
import { saveEmployee } from "@/app/(panel)/empleados/actions";

type Opt = { id: string; name: string };
type Employee = {
  id: string;
  code: string;
  first_name: string;
  last_name: string;
  cedula: string;
  phone: string | null;
  email: string | null;
  branch_id: string;
  department_id: string | null;
  position_id: string | null;
  hire_date: string;
  status: "active" | "inactive";
};

export function EmployeeForm({
  employee,
  defaultCode,
  options,
}: {
  employee?: Employee;
  defaultCode?: string;
  options: { branches: Opt[]; departments: Opt[]; positions: Opt[] };
}) {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Santo_Domingo" });
  return (
    <ActionForm action={saveEmployee} className="grid gap-5 sm:grid-cols-2">
      {({ errors, pending }) => (
        <>
          {employee && <input type="hidden" name="id" value={employee.id} />}
          <Field label="Nombre(s)" htmlFor="firstName" error={errors.firstName}>
            <Input id="firstName" name="firstName" defaultValue={employee?.first_name} autoComplete="off" />
          </Field>
          <Field label="Apellido(s)" htmlFor="lastName" error={errors.lastName}>
            <Input id="lastName" name="lastName" defaultValue={employee?.last_name} autoComplete="off" />
          </Field>
          <Field label="Cédula" htmlFor="cedula" error={errors.cedula} hint="000-0000000-0">
            <Input id="cedula" name="cedula" inputMode="numeric" defaultValue={employee ? formatCedula(employee.cedula) : ""} />
          </Field>
          <Field label="Código de empleado" htmlFor="code" error={errors.code}>
            <Input id="code" name="code" defaultValue={employee?.code ?? defaultCode} />
          </Field>
          <Field label="Teléfono" htmlFor="phone" error={errors.phone}>
            <Input id="phone" name="phone" type="tel" defaultValue={employee?.phone ?? ""} placeholder="809-555-0000" />
          </Field>
          <Field label="Correo (opcional)" htmlFor="email" error={errors.email}>
            <Input id="email" name="email" type="email" defaultValue={employee?.email ?? ""} />
          </Field>
          <Field label="Sucursal" htmlFor="branchId" error={errors.branchId}>
            <NativeSelect id="branchId" name="branchId" defaultValue={employee?.branch_id ?? (options.branches.length === 1 ? options.branches[0].id : "")}>
              <option value="" disabled>
                Elige…
              </option>
              {options.branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Departamento" htmlFor="departmentId" error={errors.departmentId}>
            <NativeSelect id="departmentId" name="departmentId" defaultValue={employee?.department_id ?? ""}>
              <option value="">Sin departamento</option>
              {options.departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Puesto" htmlFor="positionId" error={errors.positionId}>
            <NativeSelect id="positionId" name="positionId" defaultValue={employee?.position_id ?? ""}>
              <option value="">Sin puesto</option>
              {options.positions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Fecha de ingreso" htmlFor="hireDate" error={errors.hireDate}>
            <Input id="hireDate" name="hireDate" type="date" defaultValue={employee?.hire_date ?? today} />
          </Field>
          {employee && (
            <Field label="Estado" htmlFor="status" error={errors.status}>
              <NativeSelect id="status" name="status" defaultValue={employee.status}>
                <option value="active">Activo</option>
                <option value="inactive">Inactivo</option>
              </NativeSelect>
            </Field>
          )}
          <div className="sm:col-span-2">
            <SubmitButton pending={pending}>{employee ? "Guardar cambios" : "Registrar empleado"}</SubmitButton>
          </div>
        </>
      )}
    </ActionForm>
  );
}
