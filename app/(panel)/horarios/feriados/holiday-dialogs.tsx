"use client";

import { useState, useTransition } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Field, SubmitButton } from "@/components/forms";
import { FormDialog } from "@/components/form-dialog";
import { askConfirm } from "@/components/confirm";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { deleteHoliday, saveHoliday } from "../actions";

type Holiday = { id: string; date: string; name: string; surcharge_pct: number | null };

function HolidayFields({ holiday, defaultDate, errors }: { holiday?: Holiday; defaultDate: string; errors: Record<string, string[] | undefined> }) {
  return (
    <>
      {holiday && <input type="hidden" name="id" value={holiday.id} />}
      <Field label="Fecha" htmlFor="h-date" error={errors.date}>
        <Input id="h-date" name="date" type="date" defaultValue={holiday?.date ?? defaultDate} />
      </Field>
      <Field label="Nombre" htmlFor="h-name" error={errors.name}>
        <Input id="h-name" name="name" defaultValue={holiday?.name} placeholder="Aniversario de la empresa" />
      </Field>
      <Field
        label="Recargo (%) — opcional"
        htmlFor="h-pct"
        error={errors.surchargePct}
        hint="Vacío = el recargo general de feriado de las reglas laborales."
      >
        <Input id="h-pct" name="surchargePct" type="number" min={0} max={300} inputMode="decimal" defaultValue={holiday?.surcharge_pct ?? ""} />
      </Field>
    </>
  );
}

export function NewHolidayDialog({ defaultDate }: { defaultDate: string }) {
  return (
    <FormDialog
      trigger={
        <Button size="lg">
          <Plus /> Feriado de la empresa
        </Button>
      }
      title="Feriado de la empresa"
      description="Un día libre propio de tu empresa. Si coincide con un feriado nacional, este lo reemplaza."
      action={saveHoliday}
    >
      {({ errors, pending }) => (
        <>
          <HolidayFields defaultDate={defaultDate} errors={errors} />
          <SubmitButton pending={pending} className="w-full">
            Guardar
          </SubmitButton>
        </>
      )}
    </FormDialog>
  );
}

export function HolidayActions({ holiday }: { holiday: Holiday }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  return (
    <div className="flex justify-end gap-1">
      <Button variant="ghost" size="icon-sm" aria-label="Editar feriado" onClick={() => setOpen(true)}>
        <Pencil />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Eliminar feriado"
        disabled={pending}
        onClick={async () => {
          if (!(await askConfirm(`¿Eliminar "${holiday.name}"?`))) return;
          start(async () => {
            const r = await deleteHoliday(holiday.id);
            if (r?.ok) toast.success(r.message ?? "Listo");
            else if (r) toast.error(r.error);
          });
        }}
      >
        <Trash2 />
      </Button>
      <FormDialog open={open} onOpenChange={setOpen} title="Editar feriado" action={saveHoliday}>
        {({ errors, pending: p }) => (
          <>
            <HolidayFields holiday={holiday} defaultDate={holiday.date} errors={errors} />
            <SubmitButton pending={p} className="w-full">
              Guardar cambios
            </SubmitButton>
          </>
        )}
      </FormDialog>
    </div>
  );
}
