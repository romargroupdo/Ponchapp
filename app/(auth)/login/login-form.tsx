"use client";

import Link from "next/link";
import { ActionForm, Field, SubmitButton } from "@/components/forms";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { signIn } from "../actions";

export function LoginForm({ next }: { next?: string }) {
  return (
    <ActionForm action={signIn} className="space-y-5">
      {({ errors, pending }) => (
        <>
          <input type="hidden" name="next" value={next ?? "/"} />
          <Field label="Correo" htmlFor="email" error={errors.email}>
            <Input id="email" name="email" type="email" autoComplete="username" required className="h-12 text-base" />
          </Field>
          <Field label="Contraseña" htmlFor="password" error={errors.password}>
            <PasswordInput id="password" name="password" autoComplete="current-password" required className="h-12 text-base" />
          </Field>
          <label className="flex cursor-pointer items-start gap-3">
            <Checkbox name="remember" defaultChecked className="mt-0.5 size-5" />
            <span className="text-sm">
              <span className="block font-bold">Mantener sesión iniciada</span>
              <span className="block text-xs text-brand-muted">Desmárcala si usas un equipo compartido.</span>
            </span>
          </label>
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
