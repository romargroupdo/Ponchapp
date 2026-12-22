"use client";

import { ActionForm, Field, SubmitButton } from "@/components/forms";
import { Input } from "@/components/ui/input";
import { createCompany } from "../actions";

export function OnboardingForm() {
  return (
    <ActionForm action={createCompany} className="space-y-5">
      {({ errors, pending }) => (
        <>
          <Field label="Nombre de la empresa" htmlFor="name" error={errors.name}>
            <Input id="name" name="name" required className="h-12 text-base" placeholder="Ej.: Empacadora del Cibao SRL" />
          </Field>
          <Field label="RNC (opcional)" htmlFor="rnc" error={errors.rnc}>
            <Input id="rnc" name="rnc" inputMode="numeric" className="h-12 text-base" placeholder="130000000" />
          </Field>
          <Field label="Primera sucursal" htmlFor="branchName" error={errors.branchName}>
            <Input id="branchName" name="branchName" defaultValue="Principal" className="h-12 text-base" />
          </Field>
          <SubmitButton pending={pending} size="xl" className="w-full">
            Crear empresa
          </SubmitButton>
        </>
      )}
    </ActionForm>
  );
}
