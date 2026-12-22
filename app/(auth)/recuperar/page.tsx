"use client";

import Link from "next/link";
import { ActionForm, Field, SubmitButton } from "@/components/forms";
import { PillTitle } from "@/components/brand/typography";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { requestPasswordReset } from "../actions";

export default function RecoverPage() {
  return (
    <div className="space-y-8">
      <PillTitle size="md" pill="contraseña." className="text-center">
        Recupera tu
      </PillTitle>
      <Card className="rounded-3xl">
        <CardContent className="p-6 sm:p-8">
          <ActionForm action={requestPasswordReset} className="space-y-5">
            {({ errors, pending }) => (
              <>
                <Field label="Correo" htmlFor="email" error={errors.email}>
                  <Input id="email" name="email" type="email" required className="h-12 text-base" />
                </Field>
                <SubmitButton pending={pending} size="xl" className="w-full">
                  Enviar enlace
                </SubmitButton>
              </>
            )}
          </ActionForm>
        </CardContent>
      </Card>
      <p className="text-center text-sm">
        <Link href="/login" className="font-bold text-brand-label hover:underline">
          Volver a entrar
        </Link>
      </p>
    </div>
  );
}
