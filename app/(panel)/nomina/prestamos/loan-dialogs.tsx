"use client";

import { useState, useTransition } from "react";
import { Ban, Plus } from "lucide-react";
import { toast } from "sonner";
import { Field, NativeSelect, SubmitButton } from "@/components/forms";
import { FormDialog } from "@/components/form-dialog";
import { askConfirm } from "@/components/confirm";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatMoney } from "@/lib/format";
import { cancelLoan, createLoan } from "../actions";

export function NewLoanDialog({ employees, today }: { employees: { id: string; name: string }[]; today: string }) {
  const [kind, setKind] = useState("advance");
  const [principal, setPrincipal] = useState("");
  const [installments, setInstallments] = useState("3");
  const n = kind === "advance" ? 1 : Math.max(1, Number(installments) || 1);
  const quota = Number(principal) > 0 ? Math.ceil((Number(principal) * 100) / n) / 100 : 0;
  return (
    <FormDialog
      trigger={
        <Button size="lg">
          <Plus /> Nuevo préstamo o avance
        </Button>
      }
      title="Préstamo o avance"
      description="Se descuenta en las nóminas a partir de la fecha indicada. Si el neto no alcanza, la cuota pendiente pasa a la siguiente."
      action={createLoan}
    >
      {({ errors, pending }) => (
        <>
          <Field label="Empleado" htmlFor="l-emp" error={errors.employeeId}>
            <NativeSelect id="l-emp" name="employeeId" defaultValue="">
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
          <Field label="Tipo" htmlFor="l-kind" error={errors.kind}>
            <NativeSelect id="l-kind" name="kind" value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="advance">Avance de salario (se descuenta completo en la próxima nómina)</option>
              <option value="loan">Préstamo en cuotas</option>
            </NativeSelect>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Monto (RD$)" htmlFor="l-principal" error={errors.principal}>
              <Input id="l-principal" name="principal" type="number" step="0.01" min={0} inputMode="decimal" value={principal} onChange={(e) => setPrincipal(e.target.value)} />
            </Field>
            {kind === "loan" ? (
              <Field label="Cuotas" htmlFor="l-inst" error={errors.installments}>
                <Input id="l-inst" name="installments" type="number" min={1} max={120} value={installments} onChange={(e) => setInstallments(e.target.value)} />
              </Field>
            ) : (
              <input type="hidden" name="installments" value="1" />
            )}
          </div>
          {quota > 0 && (
            <p className="text-sm text-brand-muted">
              Cuota por nómina: <b className="text-white">{formatMoney(quota)}</b>
              {n > 1 && " (la última cobra solo el saldo)"}
            </p>
          )}
          <Field label="Descontar a partir de" htmlFor="l-start" error={errors.startDate}>
            <Input id="l-start" name="startDate" type="date" defaultValue={today} />
          </Field>
          <Field label="Nota (opcional)" htmlFor="l-note" error={errors.note}>
            <Input id="l-note" name="note" maxLength={200} placeholder="Ej.: emergencia médica" />
          </Field>
          <SubmitButton pending={pending} className="w-full">
            Registrar
          </SubmitButton>
        </>
      )}
    </FormDialog>
  );
}

export function CancelLoanButton({ id, label }: { id: string; label: string }) {
  const [pending, start] = useTransition();
  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={pending}
      onClick={async () =>
        (await askConfirm(`¿Cancelar ${label}? No se descontarán más cuotas; lo ya cobrado no cambia.`)) &&
        start(async () => {
          const r = await cancelLoan(id);
          if (r?.ok) toast.success(r.message ?? "Cancelado");
          else if (r && !r.ok) toast.error(r.error);
        })
      }
    >
      <Ban /> Cancelar
    </Button>
  );
}
