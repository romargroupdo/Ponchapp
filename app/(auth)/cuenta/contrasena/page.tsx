"use client";

import { ActionForm, Field, SubmitButton } from "@/components/forms";
import { PillTitle } from "@/components/brand/typography";
import { Card, CardContent } from "@/components/ui/card";
import { PasswordInput } from "@/components/ui/password-input";
import { updatePassword } from "../../actions";

export default function SetPasswordPage() {
  return (
    <div className="space-y-8">
      <PillTitle size="md" pill="contraseña." className="text-center">
        Crea tu
      </PillTitle>
      <Card className="rounded-3xl">
        <CardContent className="p-6 sm:p-8">
          <ActionForm action={updatePassword} className="space-y-5">
            {({ errors, pending }) => (
              <>
                <Field label="Nueva contraseña" htmlFor="password" error={errors.password} hint="Mínimo 10 caracteres">
                  <PasswordInput id="password" name="password" autoComplete="new-password" className="h-12 text-base" />
                </Field>
                <Field label="Repite la contraseña" htmlFor="confirm" error={errors.confirm}>
                  <PasswordInput id="confirm" name="confirm" autoComplete="new-password" className="h-12 text-base" />
                </Field>
                <SubmitButton pending={pending} size="xl" className="w-full">
                  Guardar y entrar
                </SubmitButton>
              </>
            )}
          </ActionForm>
        </CardContent>
      </Card>
    </div>
  );
}
