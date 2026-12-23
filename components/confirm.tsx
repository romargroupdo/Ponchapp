"use client";

import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/**
 * Confirmación dentro de la app. Reemplaza a `window.confirm`, que algunos navegadores
 * (los integrados en otras apps, por ejemplo) responden solos con "Cancelar".
 */
type Request = { message: string; open: boolean; resolve: (ok: boolean) => void };

let current: Request | null = null;
const listeners = new Set<() => void>();
const set = (next: Request | null) => {
  current = next;
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** Pregunta y espera la respuesta. El mensaje empieza con la acción: "¿Eliminar…? Detalle." */
export function askConfirm(message: string): Promise<boolean> {
  current?.resolve(false);
  return new Promise((resolve) => set({ message, open: true, resolve }));
}

function answer(ok: boolean) {
  if (!current?.open) return;
  current.resolve(ok);
  // Conserva el texto mientras se cierra la ventana
  set({ ...current, open: false });
}

/** Va una sola vez, en el layout del panel. */
export function ConfirmHost() {
  const request = useSyncExternalStore(subscribe, () => current, () => null);
  const message = request?.message ?? "";
  const cut = message.indexOf("? ") + 1;
  const title = cut ? message.slice(0, cut) : message;
  const detail = cut ? message.slice(cut + 1) : "";
  const verb = /^¿(\p{L}+)/u.exec(message)?.[1].toLowerCase();
  return (
    <Dialog open={request?.open ?? false} onOpenChange={(open) => !open && answer(false)}>
      <DialogContent className="rounded-3xl" {...(detail ? {} : { "aria-describedby": undefined })}>
        <DialogHeader>
          <DialogTitle className="pr-6 font-heading text-xl leading-tight font-black">{title}</DialogTitle>
          {detail && <DialogDescription>{detail}</DialogDescription>}
        </DialogHeader>
        <DialogFooter>
          <Button variant="ghost" onClick={() => answer(false)}>
            Volver
          </Button>
          <Button onClick={() => answer(true)}>{verb ? `Sí, ${verb}` : "Sí"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
