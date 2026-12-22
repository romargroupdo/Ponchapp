"use client";

import { ActionForm, Field, SubmitButton } from "@/components/forms";
import { Input } from "@/components/ui/input";
import { setKioskPin } from "@/app/(panel)/empleados/actions";

export function PinForm({ employeeId, hasPin }: { employeeId: string; hasPin: boolean }) {
  return (
    <ActionForm action={setKioskPin.bind(null, employeeId)} resetOnSuccess className="flex flex-col gap-3 sm:flex-row sm:items-end">
      {({ errors, pending }) => (
        <>
          <Field
            label={hasPin ? "Nuevo PIN" : "PIN de kiosco"}
            htmlFor="pin"
            error={errors.pin}
            hint="4 a 6 dígitos. Se usa con la cédula si el rostro no es reconocido."
            className="flex-1"
          >
            <Input id="pin" name="pin" type="password" inputMode="numeric" maxLength={6} autoComplete="new-password" />
          </Field>
          <SubmitButton pending={pending} size="default" className="h-10">
            {hasPin ? "Cambiar PIN" : "Asignar PIN"}
          </SubmitButton>
        </>
      )}
    </ActionForm>
  );
}
