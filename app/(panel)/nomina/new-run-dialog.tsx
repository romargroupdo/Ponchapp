"use client";

import { Plus } from "lucide-react";
import { Field, NativeSelect, SubmitButton } from "@/components/forms";
import { FormDialog } from "@/components/form-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createRun } from "./actions";

export function NewRunDialog({ suggested, branches, frequencyLabel, today }: { suggested: { start: string; end: string }; branches: { id: string; name: string }[]; frequencyLabel: string; today: string }) {
  return (
    <FormDialog
      trigger={
        <Button size="lg">
          <Plus /> Nueva nómina
        </Button>
      }
      title="Nueva nómina"
      description={`Frecuencia de la empresa: ${frequencyLabel}. Se calcula con la asistencia, la producción, los conceptos y los préstamos del período.`}
      action={createRun}
    >
      {({ errors, pending }) => (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Desde" htmlFor="r-start" error={errors.periodStart}>
              <Input id="r-start" name="periodStart" type="date" defaultValue={suggested.start} max={today} />
            </Field>
            <Field label="Hasta" htmlFor="r-end" error={errors.periodEnd}>
              <Input id="r-end" name="periodEnd" type="date" defaultValue={suggested.end} max={today} />
            </Field>
          </div>
          <Field label="Sucursal" htmlFor="r-branch" error={errors.branchId}>
            <NativeSelect id="r-branch" name="branchId" defaultValue="">
              <option value="">Todas las sucursales</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Fecha de pago (opcional)" htmlFor="r-pay" error={errors.payDate}>
            <Input id="r-pay" name="payDate" type="date" />
          </Field>
          <Field label="Nota (opcional)" htmlFor="r-note" error={errors.note}>
            <Input id="r-note" name="note" maxLength={300} placeholder="Ej.: primera quincena de diciembre" />
          </Field>
          <SubmitButton pending={pending} className="w-full">
            {pending ? "Calculando…" : "Crear y calcular"}
          </SubmitButton>
        </>
      )}
    </FormDialog>
  );
}
