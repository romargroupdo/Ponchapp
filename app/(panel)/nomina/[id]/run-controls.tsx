"use client";

import { useState, useTransition } from "react";
import { Ban, Calculator, Check, CheckCheck, Link2, Loader2, Plus, RotateCcw, Send, Trash2, Undo2, Wallet } from "lucide-react";
import { toast } from "sonner";
import { Field, NativeSelect, SubmitButton } from "@/components/forms";
import { FormDialog } from "@/components/form-dialog";
import { askConfirm } from "@/components/confirm";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatMoney } from "@/lib/format";
import type { PayrollStatus } from "@/lib/payroll/labels";
import { addAdjustment, createPayslipLink, deleteAdjustment, deleteRun, recalculateRun, recordPayment, transitionRun, voidAndRegenerate } from "../actions";

type Result = { ok: boolean; message?: string; error?: string } | null | undefined;

function useRun() {
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<Result>, after?: () => void) =>
    start(async () => {
      const r = await fn();
      if (r?.ok) {
        toast.success(r.message ?? "Listo");
        after?.();
      } else if (r && !r.ok) toast.error(r.error);
    });
  return { pending, run };
}

export function RunActions({ runId, status, hasItems, hasWarnings }: { runId: string; status: PayrollStatus; hasItems: boolean; hasWarnings: boolean }) {
  const { pending, run } = useRun();
  const [approveOpen, setApproveOpen] = useState(false);
  const [voidOpen, setVoidOpen] = useState(false);
  const [reason, setReason] = useState("");
  const spin = pending ? <Loader2 className="animate-spin" /> : null;

  return (
    <div className="flex flex-wrap gap-2">
      {(status === "draft" || status === "review") && (
        <Button variant="outline" disabled={pending} onClick={() => run(() => recalculateRun(runId))}>
          {spin ?? <Calculator />} Recalcular
        </Button>
      )}
      {status === "draft" && (
        <>
          <Button disabled={pending || !hasItems} onClick={() => run(() => transitionRun(runId, "review"))}>
            <Send /> Enviar a revisión
          </Button>
          <Button variant="ghost" disabled={pending} onClick={async () => (await askConfirm("¿Eliminar este borrador de nómina?")) && run(() => deleteRun(runId))}>
            <Trash2 /> Eliminar
          </Button>
        </>
      )}
      {status === "review" && (
        <>
          <Button variant="ghost" disabled={pending} onClick={() => run(() => transitionRun(runId, "draft"))}>
            <Undo2 /> Volver a borrador
          </Button>
          <Button disabled={pending} onClick={() => setApproveOpen(true)}>
            <Check /> Aprobar
          </Button>
        </>
      )}
      {status === "approved" && (
        <Button disabled={pending} onClick={async () => (await askConfirm("¿Marcar toda la nómina como pagada sin registrar el método de pago?")) && run(() => transitionRun(runId, "paid"))} variant="outline">
          <CheckCheck /> Marcar pagada
        </Button>
      )}
      {status !== "voided" && status !== "draft" && (
        <Button variant="ghost" className="text-status-absent" disabled={pending} onClick={() => setVoidOpen(true)}>
          <Ban /> Anular
        </Button>
      )}

      <Dialog open={approveOpen} onOpenChange={setApproveOpen}>
        <DialogContent className="rounded-3xl">
          <DialogHeader>
            <DialogTitle className="font-heading text-2xl font-black">¿Aprobar la nómina?</DialogTitle>
            <DialogDescription>
              Se bloquean la asistencia y la producción del período, y se cobran las cuotas de préstamos y avances. Después solo se puede corregir anulándola.
            </DialogDescription>
          </DialogHeader>
          {hasWarnings && <p className="rounded-2xl bg-status-late/10 p-3 text-sm text-status-late">Hay volantes con avisos. Revísalos antes de aprobar.</p>}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setApproveOpen(false)}>
              Cancelar
            </Button>
            <Button disabled={pending} onClick={() => run(() => transitionRun(runId, "approved"), () => setApproveOpen(false))}>
              {spin ?? <Check />} Aprobar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={voidOpen} onOpenChange={setVoidOpen}>
        <DialogContent className="rounded-3xl">
          <DialogHeader>
            <DialogTitle className="font-heading text-2xl font-black">Anular nómina</DialogTitle>
            <DialogDescription>Se desbloquea el período y se devuelven las cuotas de préstamos cobradas. Los pagos registrados quedan en el historial.</DialogDescription>
          </DialogHeader>
          <Field label="Motivo (obligatorio)" htmlFor="void-reason">
            <Textarea id="void-reason" rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ej.: faltaron las horas extra del sábado de Luis" />
          </Field>
          <DialogFooter className="gap-2">
            <Button variant="ghost" onClick={() => setVoidOpen(false)}>
              Cancelar
            </Button>
            <Button variant="outline" disabled={pending || reason.trim().length < 5} onClick={() => run(() => transitionRun(runId, "voided", reason), () => setVoidOpen(false))}>
              <Ban /> Solo anular
            </Button>
            <Button disabled={pending || reason.trim().length < 5} onClick={() => run(() => voidAndRegenerate(runId, reason))}>
              {spin ?? <RotateCcw />} Anular y regenerar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function AdjustmentDialog({ runId, employees }: { runId: string; employees: { id: string; name: string }[] }) {
  const [kind, setKind] = useState("income");
  return (
    <FormDialog
      trigger={
        <Button variant="outline" size="sm">
          <Plus /> Ajuste
        </Button>
      }
      title="Agregar ajuste"
      description="Un ingreso o descuento solo para esta nómina (bono, corrección, descuento puntual). La nómina se recalcula."
      action={addAdjustment}
    >
      {({ errors, pending }) => (
        <>
          <input type="hidden" name="runId" value={runId} />
          <Field label="Empleado" htmlFor="a-emp" error={errors.employeeId}>
            <NativeSelect id="a-emp" name="employeeId" defaultValue="">
              <option value="" disabled>
                Elige…
              </option>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Tipo" htmlFor="a-kind" error={errors.kind}>
              <NativeSelect id="a-kind" name="kind" value={kind} onChange={(e) => setKind(e.target.value)}>
                <option value="income">Ingreso (suma)</option>
                <option value="deduction">Descuento (resta)</option>
              </NativeSelect>
            </Field>
            <Field label="Monto (RD$)" htmlFor="a-amount" error={errors.amount}>
              <Input id="a-amount" name="amount" type="number" step="0.01" min={0} inputMode="decimal" />
            </Field>
          </div>
          <Field label="Descripción" htmlFor="a-desc" error={errors.description}>
            <Input id="a-desc" name="description" maxLength={80} placeholder={kind === "income" ? "Ej.: bono de Navidad" : "Ej.: herramienta extraviada"} />
          </Field>
          {kind === "income" && (
            <div className="flex flex-wrap gap-4 text-sm font-semibold">
              <label className="flex items-center gap-2">
                <input type="checkbox" name="affectsTss" defaultChecked className="size-4" /> Cotiza a la TSS
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" name="affectsIsr" defaultChecked className="size-4" /> Paga ISR
              </label>
            </div>
          )}
          <SubmitButton pending={pending} className="w-full">
            Agregar y recalcular
          </SubmitButton>
        </>
      )}
    </FormDialog>
  );
}

export function DeleteAdjustmentButton({ id, runId }: { id: string; runId: string }) {
  const { pending, run } = useRun();
  return (
    <Button variant="ghost" size="icon-sm" aria-label="Eliminar ajuste" disabled={pending} onClick={async () => (await askConfirm("¿Eliminar este ajuste?")) && run(() => deleteAdjustment(id, runId))}>
      <Trash2 />
    </Button>
  );
}

export function PaymentDialog({ runId, items, today }: { runId: string; items: { id: string; name: string; net: number }[]; today: string }) {
  const total = items.reduce((a, i) => a + i.net, 0);
  return (
    <FormDialog
      trigger={
        <Button size="sm">
          <Wallet /> Registrar pago
        </Button>
      }
      title="Registrar pago"
      description="La app no mueve dinero: solo deja constancia de que pagaste, cómo y cuándo."
      action={recordPayment}
    >
      {({ errors, pending }) => (
        <>
          <input type="hidden" name="runId" value={runId} />
          <Field label="¿Qué se pagó?" htmlFor="p-item" error={errors.itemId}>
            <NativeSelect id="p-item" name="itemId" defaultValue="">
              <option value="">Todos los pendientes ({formatMoney(total)})</option>
              {items.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name} ({formatMoney(i.net)})
                </option>
              ))}
            </NativeSelect>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Método" htmlFor="p-method" error={errors.method}>
              <NativeSelect id="p-method" name="method" defaultValue="transfer">
                <option value="transfer">Transferencia</option>
                <option value="cash">Efectivo</option>
                <option value="check">Cheque</option>
              </NativeSelect>
            </Field>
            <Field label="Fecha" htmlFor="p-date" error={errors.paidAt}>
              <Input id="p-date" name="paidAt" type="date" defaultValue={today} />
            </Field>
          </div>
          <Field label="Referencia (opcional)" htmlFor="p-ref" error={errors.reference}>
            <Input id="p-ref" name="reference" maxLength={80} placeholder="Nº de lote, de cheque o de transferencia" />
          </Field>
          <SubmitButton pending={pending} className="w-full">
            Registrar
          </SubmitButton>
        </>
      )}
    </FormDialog>
  );
}

export function ShareSlipButton({ itemId }: { itemId: string }) {
  const [pending, start] = useTransition();
  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await createPayslipLink(itemId);
          if (!r.ok || !r.url) {
            toast.error(r.error ?? "No se pudo crear el enlace");
            return;
          }
          try {
            await navigator.clipboard.writeText(r.url);
            toast.success("Enlace copiado. Vence en 72 horas.");
          } catch {
            prompt("Copia el enlace (vence en 72 horas):", r.url);
          }
        })
      }
    >
      {pending ? <Loader2 className="animate-spin" /> : <Link2 />} Compartir
    </Button>
  );
}
