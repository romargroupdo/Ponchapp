"use client";

import { useState } from "react";
import { UserPlus } from "lucide-react";
import { FormDialog } from "@/components/form-dialog";
import { Field, NativeSelect, SubmitButton } from "@/components/forms";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { addMember } from "../actions";

type Opt = { id: string; name: string };
type Emp = { id: string; first_name: string; last_name: string; code: string };

export function MemberDialog({ branches, employees }: { branches: Opt[]; employees: Emp[] }) {
  const [role, setRole] = useState<"admin" | "supervisor" | "employee">("supervisor");
  return (
    <FormDialog
      title="Dar acceso"
      description="Si la persona no tiene cuenta, se crea. Deja la contraseña vacía para enviarle una invitación por correo."
      action={addMember}
      trigger={
        <Button size="lg">
          <UserPlus /> Dar acceso
        </Button>
      }
    >
      {({ errors, pending }) => (
        <>
          <Field label="Nombre completo" htmlFor="m-name" error={errors.fullName}>
            <Input id="m-name" name="fullName" />
          </Field>
          <Field label="Correo" htmlFor="m-email" error={errors.email}>
            <Input id="m-email" name="email" type="email" />
          </Field>
          <Field label="Rol" htmlFor="m-role" error={errors.role}>
            <NativeSelect id="m-role" name="role" value={role} onChange={(e) => setRole(e.target.value as typeof role)}>
              <option value="supervisor">Supervisor</option>
              <option value="admin">Administrador</option>
              <option value="employee">Empleado (portal)</option>
            </NativeSelect>
          </Field>
          {role === "supervisor" && (
            <Field label="Sucursal que supervisa" htmlFor="m-branch" error={errors.branchId}>
              <NativeSelect id="m-branch" name="branchId" defaultValue="">
                <option value="" disabled>
                  Elige…
                </option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          )}
          {role === "employee" && (
            <Field label="Empleado" htmlFor="m-emp" error={errors.employeeId} hint="Solo aparecen empleados sin usuario vinculado.">
              <NativeSelect id="m-emp" name="employeeId" defaultValue="">
                <option value="" disabled>
                  Elige…
                </option>
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.code} · {e.first_name} {e.last_name}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          )}
          <Field label="Contraseña temporal (opcional)" htmlFor="m-pass" error={errors.password} hint="Mínimo 10 caracteres. Vacío = invitación por correo.">
            <PasswordInput id="m-pass" name="password" autoComplete="new-password" />
          </Field>
          <SubmitButton pending={pending} className="w-full">
            Dar acceso
          </SubmitButton>
        </>
      )}
    </FormDialog>
  );
}
