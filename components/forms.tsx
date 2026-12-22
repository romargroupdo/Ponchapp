"use client";

import { startTransition, useActionState, useEffect, useRef, type ReactNode } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import type { ActionState } from "@/lib/actions";

type Action = (prev: ActionState<unknown>, fd: FormData) => Promise<ActionState<unknown>>;

/**
 * Formulario conectado a una Server Action: maneja pending, toasts y errores por campo.
 * Los hijos pueden ser una función que recibe los errores por campo.
 */
export function ActionForm({
  action,
  children,
  className,
  onSuccess,
  resetOnSuccess = false,
}: {
  action: Action;
  children: ReactNode | ((ctx: { errors: Record<string, string[] | undefined>; pending: boolean }) => ReactNode);
  className?: string;
  onSuccess?: (state: Extract<ActionState<unknown>, { ok: true }>) => void;
  resetOnSuccess?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (!state) return;
    if (state.ok) {
      if (state.message) toast.success(state.message);
      if (resetOnSuccess) formRef.current?.reset();
      onSuccess?.(state);
    } else {
      toast.error(state.error);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const errors = state && !state.ok ? (state.fieldErrors ?? {}) : {};
  return (
    <form
      ref={formRef}
      className={className}
      noValidate
      // Se envía manualmente para que React no reinicie el formulario: si hay
      // errores, la persona no pierde lo que escribió.
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => formAction(fd));
      }}
    >
      {typeof children === "function" ? children({ errors, pending }) : children}
    </form>
  );
}

export function Field({
  label,
  htmlFor,
  error,
  hint,
  children,
  className,
}: {
  label: ReactNode;
  htmlFor?: string;
  error?: string[] | string;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const msg = Array.isArray(error) ? error[0] : error;
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={htmlFor} className="label-caps !text-[0.68rem]">
        {label}
      </Label>
      {children}
      {msg ? (
        <p className="text-sm font-semibold text-status-absent">{msg}</p>
      ) : hint ? (
        <p className="text-xs text-brand-muted">{hint}</p>
      ) : null}
    </div>
  );
}

export function SubmitButton({
  children,
  pending,
  className,
  size = "lg",
  variant,
}: {
  children: ReactNode;
  pending?: boolean;
  className?: string;
  size?: "default" | "lg" | "xl";
  variant?: "default" | "outline" | "secondary" | "destructive";
}) {
  return (
    <Button type="submit" size={size} variant={variant} disabled={pending} className={className}>
      {pending && <Loader2 className="animate-spin" />}
      {children}
    </Button>
  );
}

/** <select> nativo con el estilo de la app (más robusto en tablets que un popover). */
export function NativeSelect({
  className,
  children,
  ...props
}: React.ComponentProps<"select">) {
  return (
    <select
      className={cn(
        "h-10 w-full rounded-xl border border-input bg-brand-navy/60 px-3 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 disabled:opacity-50",
        className,
      )}
      {...props}
    >
      {children}
    </select>
  );
}
