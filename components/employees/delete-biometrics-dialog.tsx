"use client";

import { Trash2 } from "lucide-react";
import { FormDialog } from "@/components/form-dialog";
import { Field, SubmitButton } from "@/components/forms";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { deleteBiometrics } from "@/app/(panel)/empleados/actions";

export function DeleteBiometricsDialog({ employeeId }: { employeeId: string }) {
  return (
    <FormDialog
      title="Borrar datos biométricos"
      description="Se eliminan todos los vectores faciales del empleado y se revoca su consentimiento. Podrá ponchar con cédula + PIN. Esta acción queda en la auditoría y no se puede deshacer (habría que enrolar de nuevo)."
      action={deleteBiometrics.bind(null, employeeId)}
      trigger={
        <Button variant="destructive" size="sm">
          <Trash2 /> Borrar biometría
        </Button>
      }
    >
      {({ errors, pending }) => (
        <>
          <Field label="Motivo" htmlFor="reason" error={errors.reason}>
            <Textarea id="reason" name="reason" placeholder="Ej.: Solicitud del empleado" />
          </Field>
          <SubmitButton pending={pending} variant="destructive" className="w-full">
            Borrar definitivamente
          </SubmitButton>
        </>
      )}
    </FormDialog>
  );
}
