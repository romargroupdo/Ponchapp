"use client";

import { useState, type ReactNode } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ActionForm } from "@/components/forms";
import type { ActionState } from "@/lib/actions";

type Action = (prev: ActionState<unknown>, fd: FormData) => Promise<ActionState<unknown>>;

/** Botón que abre un diálogo con un formulario; se cierra al guardar con éxito. */
export function FormDialog({
  trigger,
  title,
  description,
  action,
  children,
  open: controlledOpen,
  onOpenChange,
}: {
  trigger?: ReactNode;
  title: string;
  description?: string;
  action: Action;
  children: (ctx: { errors: Record<string, string[] | undefined>; pending: boolean }) => ReactNode;
  /** Control externo (p. ej. abrir desde un menú) */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [innerOpen, setInnerOpen] = useState(false);
  const open = controlledOpen ?? innerOpen;
  const setOpen = onOpenChange ?? setInnerOpen;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent className="max-h-[92dvh] overflow-y-auto rounded-3xl sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-heading text-2xl font-black">{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <ActionForm action={action} onSuccess={() => setOpen(false)} className="space-y-4">
          {children}
        </ActionForm>
      </DialogContent>
    </Dialog>
  );
}
