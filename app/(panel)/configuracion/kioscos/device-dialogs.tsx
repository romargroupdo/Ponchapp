"use client";

import { useState, useTransition } from "react";
import { Copy, MoreHorizontal, Plus, Power, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ActionForm, Field, NativeSelect, SubmitButton } from "@/components/forms";
import { askConfirm } from "@/components/confirm";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { createDevice, deleteDevice, resetDevice, toggleDevice } from "./actions";

/** Muestra el código de vinculación grande, con botón para copiar. */
export function PairingCode({ code }: { code: string }) {
  const pretty = `${code.slice(0, 4)}-${code.slice(4)}`;
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl bg-brand-navy px-4 py-3">
      <span className="font-mono text-2xl font-black tracking-[0.2em] text-brand-yellow">{pretty}</span>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label="Copiar código"
        onClick={() => {
          void navigator.clipboard?.writeText(code);
          toast.success("Código copiado");
        }}
      >
        <Copy />
      </Button>
    </div>
  );
}

function CodeResult({ code, onClose }: { code: string; onClose: () => void }) {
  return (
    <div className="space-y-4">
      <p className="text-sm text-brand-muted">
        En la tablet o computadora del kiosco abre <b className="text-white">/kiosco</b> y escribe este código y el PIN. El código sirve una sola vez.
      </p>
      <PairingCode code={code} />
      <Button size="lg" className="w-full" onClick={onClose}>
        Listo
      </Button>
    </div>
  );
}

export function NewDeviceDialog({ branches }: { branches: { id: string; name: string }[] }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (!v) setCode(null);
      }}
    >
      <DialogTrigger asChild>
        <Button size="lg">
          <Plus /> Nuevo kiosco
        </Button>
      </DialogTrigger>
      <DialogContent className="rounded-3xl sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-heading text-2xl font-black">{code ? "Kiosco creado" : "Nuevo kiosco"}</DialogTitle>
          {!code && <DialogDescription>Cada tablet o computadora que se use para ponchar es un kiosco.</DialogDescription>}
        </DialogHeader>
        {code ? (
          <CodeResult code={code} onClose={() => setOpen(false)} />
        ) : (
          <ActionForm
            action={createDevice}
            className="space-y-4"
            onSuccess={(s) => setCode((s.data as { pairingCode: string }).pairingCode)}
          >
            {({ errors, pending }) => (
              <>
                <Field label="Nombre" htmlFor="d-name" error={errors.name}>
                  <Input id="d-name" name="name" placeholder="Entrada principal" />
                </Field>
                <Field label="Sucursal" htmlFor="d-branch" error={errors.branchId}>
                  <NativeSelect id="d-branch" name="branchId" defaultValue={branches.length === 1 ? branches[0].id : ""}>
                    <option value="" disabled>
                      Elige…
                    </option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </NativeSelect>
                </Field>
                <Field label="PIN del dispositivo" htmlFor="d-pin" error={errors.pin} hint="4 a 8 dígitos. Se pide para vincular y para salir del modo kiosco.">
                  <Input id="d-pin" name="pin" type="password" inputMode="numeric" autoComplete="new-password" maxLength={8} />
                </Field>
                <SubmitButton pending={pending} className="w-full">
                  Crear kiosco
                </SubmitButton>
              </>
            )}
          </ActionForm>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function DeviceMenu({ id, name, active }: { id: string; name: string; active: boolean }) {
  const [resetOpen, setResetOpen] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; message?: string; error?: string } | null>) =>
    start(async () => {
      const r = await fn();
      if (r?.ok) toast.success(r.message ?? "Listo");
      else if (r && !r.ok) toast.error(r.error);
    });

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={`Opciones de ${name}`} disabled={pending}>
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setResetOpen(true)}>
            <RefreshCw /> Reiniciar vinculación
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => run(() => toggleDevice(id, !active))}>
            <Power /> {active ? "Desactivar" : "Activar"}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            onSelect={async () => {
              if ((await askConfirm(`¿Eliminar el kiosco "${name}"? Sus ponches se conservan.`))) run(() => deleteDevice(id));
            }}
          >
            <Trash2 /> Eliminar
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog
        open={resetOpen}
        onOpenChange={(v) => {
          setResetOpen(v);
          if (!v) setCode(null);
        }}
      >
        <DialogContent className="rounded-3xl sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-heading text-2xl font-black">{code ? "Nuevo código" : "Reiniciar vinculación"}</DialogTitle>
            {!code && (
              <DialogDescription>
                El equipo actual de “{name}” dejará de funcionar de inmediato y se generará un código nuevo. Úsalo si el equipo se perdió, se cambió o se borró el navegador.
              </DialogDescription>
            )}
          </DialogHeader>
          {code ? (
            <CodeResult code={code} onClose={() => setResetOpen(false)} />
          ) : (
            <ActionForm action={resetDevice} className="space-y-4" onSuccess={(s) => setCode((s.data as { pairingCode: string }).pairingCode)}>
              {({ errors, pending: p }) => (
                <>
                  <input type="hidden" name="id" value={id} />
                  <Field label="PIN nuevo (opcional)" htmlFor="r-pin" error={errors.pin} hint="Déjalo vacío para conservar el PIN actual.">
                    <Input id="r-pin" name="pin" type="password" inputMode="numeric" autoComplete="new-password" maxLength={8} />
                  </Field>
                  <SubmitButton pending={p} className="w-full">
                    Reiniciar y generar código
                  </SubmitButton>
                </>
              )}
            </ActionForm>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
