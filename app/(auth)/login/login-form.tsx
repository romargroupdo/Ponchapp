"use client";

import Link from "next/link";
import { ActionForm, Field, SubmitButton } from "@/components/forms";
import { Input } from "@/components/ui/input";
import { signIn } from "../actions";

export function LoginForm({ next }: { next?: string }) {
  return (
    <ActionForm action={signIn} className="space-y-5">
      {({ errors, pending }) => (
        <>
          <input type="hidden" name="next" value={next ?? "/"} />
          <Field label="Correo" htmlFor="email" error={errors.email}>
            <Input id="email" name="email" type="email" autoComplete="email" required className="h-12 text-base" />
          </Field>
          <Field label="Contraseña" htmlFor="password" error={errors.password}>
            <Input id="password" name="password" type="password" autoComplete="current-password" required className="h-12 text-base" />
          </Field>
          <SubmitButton pending={pending} size="xl" className="w-full">
            Entrar
          </SubmitButton>
          <p className="text-center text-sm text-brand-muted">
            <Link href="/recuperar" className="font-bold text-brand-label hover:underline">
              ¿Olvidaste tu contraseña?
            </Link>
          </p>
        </>
      )}
    </ActionForm>
  );
}
