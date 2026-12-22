"use client";

import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PinDots, PinPad } from "./pin-pad";

/** Salir del modo kiosco: requiere el PIN del dispositivo. */
export function ExitDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  const submit = async () => {
    setPending(true);
    setError("");
    try {
      const res = await fetch("/api/kiosk/unpair", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pin }) });
      if (res.ok) {
        window.location.reload();
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      setError(data.error ?? "No se pudo salir");
    } catch {
      setError("Sin conexión con el servidor");
    }
    setPin("");
    setPending(false);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setPin("");
        setError("");
        onOpenChange(v);
      }}
    >
      <DialogContent className="max-h-[calc(100dvh-1rem)] max-w-sm overflow-y-auto rounded-3xl bg-brand-card p-6 sm:max-w-sm short:max-w-3xl short:grid-cols-2 short:items-center short:p-4 short:pr-14">
        <div className="grid gap-4">
        <DialogHeader className="text-left">
          <DialogTitle className="text-2xl font-black">Salir del kiosco</DialogTitle>
          <DialogDescription className="text-brand-muted">
            Escribe el PIN del dispositivo. Para volver a usarlo como kiosco habrá que vincularlo otra vez.
          </DialogDescription>
        </DialogHeader>
        <div className="flex h-14 items-center justify-center rounded-2xl bg-brand-navy">
          <PinDots length={pin.length} max={8} />
        </div>
        {error && <p className="text-center text-sm font-bold text-status-absent">{error}</p>}
        </div>
        <PinPad value={pin} onChange={setPin} maxLength={8} disabled={pending} enterLabel="Salir" enterDisabled={pin.length < 4} onEnter={submit} />
      </DialogContent>
    </Dialog>
  );
}
