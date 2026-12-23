"use client";

import { useState, useTransition } from "react";
import { Ban, CheckCheck, ImageIcon, MoreHorizontal, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { FormDialog } from "@/components/form-dialog";
import { ActionForm, Field, NativeSelect, SubmitButton } from "@/components/forms";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { PUNCH_TYPE_LABEL, punchTypeOptions, type PunchType } from "@/lib/kiosk/labels";
import { addStaffPunch, correctPunch, reviewPunch, voidPunch } from "./actions";

function TypeSelect({ name, defaultValue, punchLunch }: { name: string; defaultValue?: PunchType; punchLunch: boolean }) {
  return (
    <NativeSelect id={`${name}-type`} name={name} defaultValue={defaultValue ?? ""}>
      {!defaultValue && (
        <option value="" disabled>
          Elige…
        </option>
      )}
      {punchTypeOptions(punchLunch, defaultValue).map((t) => (
        <option key={t} value={t}>
          {PUNCH_TYPE_LABEL[t]}
        </option>
      ))}
    </NativeSelect>
  );
}

export function AddPunchDialog({ employees, defaultAt, punchLunch }: { employees: { id: string; name: string }[]; defaultAt: string; punchLunch: boolean }) {
  return (
    <FormDialog
      title="Agregar ponche"
      description="Para olvidos o fallas del kiosco. Queda registrado con tu nombre y el motivo."
      action={addStaffPunch}
      trigger={
        <Button size="lg">
          <Plus /> Agregar ponche
        </Button>
      }
    >
      {({ errors, pending }) => (
        <>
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
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Fecha y hora" htmlFor="a-at" error={errors.at}>
              <Input id="a-at" name="at" type="datetime-local" defaultValue={defaultAt} />
            </Field>
            <Field label="Tipo" htmlFor="type-type" error={errors.type}>
              <TypeSelect name="type" punchLunch={punchLunch} />
            </Field>
          </div>
          <Field label="Motivo" htmlFor="a-reason" error={errors.reason}>
            <Textarea id="a-reason" name="reason" rows={2} placeholder="Ej.: olvidó ponchar la salida, confirmado con el supervisor" />
          </Field>
          <SubmitButton pending={pending} className="w-full">
            Agregar
          </SubmitButton>
        </>
      )}
    </FormDialog>
  );
}

export type PunchRowData = {
  id: string;
  employeeName: string;
  type: PunchType;
  atLocal: string;
  needsReview: boolean;
  voided: boolean;
  evidenceUrl: string | null;
};

export function PunchActions({ punch, punchLunch }: { punch: PunchRowData; punchLunch: boolean }) {
  const [dialog, setDialog] = useState<null | "correct" | "void" | "evidence">(null);
  const [pending, start] = useTransition();
  const close = () => setDialog(null);

  return (
    <>
      <div className="flex items-center justify-end gap-1">
        {punch.evidenceUrl && (
          <Button variant="ghost" size="icon-sm" aria-label="Ver evidencia" onClick={() => setDialog("evidence")}>
            <ImageIcon />
          </Button>
        )}
        {!punch.voided && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label="Opciones del ponche" disabled={pending}>
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {punch.needsReview && (
                <DropdownMenuItem
                  onSelect={() =>
                    start(async () => {
                      const r = await reviewPunch(punch.id);
                      if (r?.ok) toast.success(r.message);
                      else if (r) toast.error(r.error);
                    })
                  }
                >
                  <CheckCheck /> Marcar como revisado
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onSelect={() => setDialog("correct")}>
                <Pencil /> Corregir hora o tipo
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={() => setDialog("void")}>
                <Ban /> Anular
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      <Dialog open={dialog === "correct"} onOpenChange={(v) => !v && close()}>
        <DialogContent className="rounded-3xl sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-heading text-2xl font-black">Corregir ponche</DialogTitle>
            <DialogDescription>{punch.employeeName}. El cambio queda en la auditoría con el valor anterior.</DialogDescription>
          </DialogHeader>
          <ActionForm action={correctPunch} onSuccess={close} className="space-y-4">
            {({ errors, pending: p }) => (
              <>
                <input type="hidden" name="id" value={punch.id} />
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Fecha y hora" htmlFor="c-at" error={errors.at}>
                    <Input id="c-at" name="at" type="datetime-local" defaultValue={punch.atLocal} />
                  </Field>
                  <Field label="Tipo" htmlFor="type-type" error={errors.type}>
                    <TypeSelect name="type" defaultValue={punch.type} punchLunch={punchLunch} />
                  </Field>
                </div>
                <Field label="Motivo" htmlFor="c-reason" error={errors.reason}>
                  <Textarea id="c-reason" name="reason" rows={2} />
                </Field>
                <SubmitButton pending={p} className="w-full">
                  Guardar corrección
                </SubmitButton>
              </>
            )}
          </ActionForm>
        </DialogContent>
      </Dialog>

      <Dialog open={dialog === "void"} onOpenChange={(v) => !v && close()}>
        <DialogContent className="rounded-3xl sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-heading text-2xl font-black">Anular ponche</DialogTitle>
            <DialogDescription>
              {punch.employeeName} · {PUNCH_TYPE_LABEL[punch.type]}. No se borra: queda anulado y deja de contar para la asistencia.
            </DialogDescription>
          </DialogHeader>
          <ActionForm action={voidPunch} onSuccess={close} className="space-y-4">
            {({ errors, pending: p }) => (
              <>
                <input type="hidden" name="id" value={punch.id} />
                <Field label="Motivo" htmlFor="v-reason" error={errors.reason}>
                  <Textarea id="v-reason" name="reason" rows={2} placeholder="Ej.: ponche duplicado, la persona no era el empleado" />
                </Field>
                <SubmitButton pending={p} className="w-full" variant="destructive">
                  Anular ponche
                </SubmitButton>
              </>
            )}
          </ActionForm>
        </DialogContent>
      </Dialog>

      <Dialog open={dialog === "evidence"} onOpenChange={(v) => !v && close()}>
        <DialogContent className="rounded-3xl sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-heading text-xl font-black">Evidencia</DialogTitle>
            <DialogDescription>{punch.employeeName}</DialogDescription>
          </DialogHeader>
          {punch.evidenceUrl && (
            // eslint-disable-next-line @next/next/no-img-element -- URL firmada de corta duración
            <img src={punch.evidenceUrl} alt={`Evidencia del ponche de ${punch.employeeName}`} className="aspect-square w-full rounded-2xl object-cover" />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
