"use client";

import { useFormStatus } from "react-dom";
import { Loader2, LogOut, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { signOut } from "@/app/(auth)/actions";

function SignOutButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="outline" className="w-full" disabled={pending}>
      {pending ? <Loader2 className="size-4 animate-spin" /> : <LogOut className="size-4" />}
      {pending ? "Cerrando…" : "Cerrar sesión"}
    </Button>
  );
}

/** Usuario actual y botón de cerrar sesión, siempre a la vista (barra lateral y menú móvil) */
export function UserMenu({ name, email, roleLabel }: { name: string; email: string; roleLabel: string }) {
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3 px-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-card-hover">
          <UserRound className="size-5 text-brand-label" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-bold" title={email}>
            {name || email}
          </span>
          <span className="block text-xs text-brand-muted">{roleLabel}</span>
        </span>
      </div>
      <form action={signOut}>
        <SignOutButton />
      </form>
    </div>
  );
}
