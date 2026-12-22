"use client";

import { ActionForm, Field, NativeSelect, SubmitButton } from "@/components/forms";
import { Input } from "@/components/ui/input";
import { saveCompensation } from "@/app/(panel)/empleados/actions";

type Comp = {
  pay_type: "hourly" | "piece" | "mixed";
  hourly_rate: number;
  bank_id: number | null;
  bank_account_type: "savings" | "checking" | null;
  bank_account_last4: string | null;
} | null;

export function CompensationForm({
  employeeId,
  compensation,
  banks,
}: {
  employeeId: string;
  compensation: Comp;
  banks: { id: number; name: string }[];
}) {
  return (
    <ActionForm action={saveCompensation.bind(null, employeeId)} resetOnSuccess className="grid gap-5 sm:grid-cols-2">
      {({ errors, pending }) => (
        <>
          <Field label="Tipo de pago" htmlFor="payType" error={errors.payType}>
            <NativeSelect id="payType" name="payType" defaultValue={compensation?.pay_type ?? "hourly"}>
              <option value="hourly">Por hora</option>
              <option value="piece">Por producción</option>
              <option value="mixed">Mixto (hora + producción)</option>
            </NativeSelect>
          </Field>
          <Field label="Tarifa por hora (RD$)" htmlFor="hourlyRate" error={errors.hourlyRate}>
            <Input id="hourlyRate" name="hourlyRate" type="number" step="0.01" min="0" defaultValue={compensation?.hourly_rate ?? 0} />
          </Field>
          <Field label="Banco" htmlFor="bankId" error={errors.bankId}>
            <NativeSelect id="bankId" name="bankId" defaultValue={compensation?.bank_id?.toString() ?? ""}>
              <option value="">Sin banco (pago en efectivo/cheque)</option>
              {banks.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Tipo de cuenta" htmlFor="bankAccountType" error={errors.bankAccountType}>
            <NativeSelect id="bankAccountType" name="bankAccountType" defaultValue={compensation?.bank_account_type ?? ""}>
              <option value="">—</option>
              <option value="savings">Ahorros</option>
              <option value="checking">Corriente</option>
            </NativeSelect>
          </Field>
          <Field
            label="Número de cuenta"
            htmlFor="bankAccount"
            error={errors.bankAccount}
            hint={
              compensation?.bank_account_last4
                ? `Guardada: •••• ${compensation.bank_account_last4}. Déjalo vacío para no cambiarla.`
                : "Se guarda cifrada (AES-256). Solo se muestran los últimos 4 dígitos."
            }
            className="sm:col-span-2"
          >
            <Input id="bankAccount" name="bankAccount" inputMode="numeric" autoComplete="off" placeholder="Solo dígitos" />
          </Field>
          <div className="sm:col-span-2">
            <SubmitButton pending={pending}>Guardar pago y banco</SubmitButton>
          </div>
        </>
      )}
    </ActionForm>
  );
}
