"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BadgeLabel } from "@/components/brand/typography";
import { PinDots, PinPad } from "./pin-pad";
import { formatCedula, isValidCedula } from "@/lib/format";

export type ManualSubmit = (cedula: string, pin: string) => Promise<string | null>;

/**
 * Ponche alterno: cédula (11 dígitos) y luego PIN del empleado (4-6 dígitos).
 * `onSubmit` devuelve un mensaje de error o null si se registró.
 */
export function ManualPunchDialog({ open, onOpenChange, onSubmit }: { open: boolean; onOpenChange: (v: boolean) => void; onSubmit: ManualSubmit }) {
  const [step, setStep] = useState<"cedula" | "pin">("cedula");
  const [cedula, setCedula] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  const reset = () => {
    setStep("cedula");
    setCedula("");
    setPin("");
    setError("");
    setPending(false);
  };

  const submit = async () => {
    setPending(true);
    setError("");
    const err = await onSubmit(cedula, pin);
    setPending(false);
    if (err) {
      setError(err);
      setPin("");
    } else {
      reset();
    }
  };

  const cedulaValid = isValidCedula(cedula);
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) reset();
        onOpenChange(v);
      }}
    >
      <DialogContent className="max-h-[calc(100dvh-1rem)] max-w-md overflow-y-auto rounded-3xl bg-brand-card p-6 sm:max-w-md short:max-w-3xl short:grid-cols-2 short:items-center short:p-4 short:pr-14">
        {/* Con la pantalla baja, el teclado va al lado */}
        <div className="grid gap-4">
        <DialogHeader className="space-y-2 text-left">
          <BadgeLabel badge={step === "cedula" ? "1 / 2" : "2 / 2"}>{step === "cedula" ? "TU CÉDULA" : "TU PIN"}</BadgeLabel>
          <DialogTitle className="text-2xl font-black">{step === "cedula" ? "Escribe tu cédula" : "Escribe tu PIN"}</DialogTitle>
          <DialogDescription className="text-brand-muted">
            {step === "cedula" ? "Sin guiones. El ponche quedará para revisión del supervisor." : `Cédula ${formatCedula(cedula)}`}
          </DialogDescription>
        </DialogHeader>

        <div className="flex h-14 items-center justify-center rounded-2xl bg-brand-navy text-2xl font-black tracking-wider">
          {step === "cedula" ? (
            <span className={cedula.length === 11 && !cedulaValid ? "text-status-absent" : undefined}>
              {cedula.length === 11 ? formatCedula(cedula) : cedula || <span className="text-brand-muted/50">000-0000000-0</span>}
            </span>
          ) : (
            <PinDots length={pin.length} max={6} />
          )}
        </div>
        {step === "cedula" && cedula.length === 11 && !cedulaValid && (
          <p className="text-center text-sm font-bold text-status-absent">Esa cédula no es válida. Revísala.</p>
        )}
        {error && <p className="text-center text-sm font-bold text-status-absent">{error}</p>}

        </div>

        {step === "cedula" ? (
          <PinPad value={cedula} onChange={setCedula} maxLength={11} enterLabel="Seguir" enterDisabled={!cedulaValid} onEnter={() => setStep("pin")} />
        ) : (
          <PinPad
            value={pin}
            onChange={setPin}
            maxLength={6}
            disabled={pending}
            enterLabel={pending ? "…" : "Ponchar"}
            enterDisabled={pin.length < 4}
            onEnter={submit}
          />
        )}
        {pending && <Loader2 className="mx-auto size-6 animate-spin text-brand-yellow" />}
        {step === "pin" && !pending && (
          <button type="button" className="text-sm font-bold text-brand-muted underline" onClick={() => { setStep("cedula"); setPin(""); setError(""); }}>
            Cambiar cédula
          </button>
        )}
      </DialogContent>
    </Dialog>
  );
}
