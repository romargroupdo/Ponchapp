"use client";

import { useState, useTransition } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Field, NativeSelect, SubmitButton } from "@/components/forms";
import { FormDialog } from "@/components/form-dialog";
import { askConfirm } from "@/components/confirm";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { deleteEntry, saveEntry } from "../actions";

type Option = { id: string; name: string };
export type Entry = { id: string; employee_id: string; item_id: string; work_date: string; quantity: number; note: string | null };
type Lists = { employees: Option[]; items: (Option & { unit: string })[]; today: string; minDate: string };

function EntryFields({ entry, lists, errors }: { entry?: Entry; lists: Lists; errors: Record<string, string[] | undefined> }) {
  return (
    <>
      {entry && <input type="hidden" name="id" value={entry.id} />}
      <Field label="Empleado" htmlFor="e-emp" error={errors.employeeId}>
        <NativeSelect id="e-emp" name="employeeId" defaultValue={entry?.employee_id ?? ""}>
          <option value="" disabled>
            Elige…
          </option>
          {lists.employees.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Producto" htmlFor="e-item" error={errors.itemId}>
        <NativeSelect id="e-item" name="itemId" defaultValue={entry?.item_id ?? ""}>
          <option value="" disabled>
            Elige…
          </option>
          {lists.items.map((i) => (
            <option key={i.id} value={i.id}>
              {i.name} ({i.unit})
            </option>
          ))}
        </NativeSelect>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Fecha" htmlFor="e-date" error={errors.workDate}>
          <Input id="e-date" name="workDate" type="date" min={lists.minDate} max={lists.today} defaultValue={entry?.work_date ?? lists.today} />
        </Field>
        <Field label="Cantidad" htmlFor="e-qty" error={errors.quantity}>
          <Input id="e-qty" name="quantity" type="number" step="0.01" min={0} inputMode="decimal" defaultValue={entry?.quantity ?? ""} autoFocus={!!entry} />
        </Field>
      </div>
      <Field label="Nota (opcional)" htmlFor="e-note" error={errors.note}>
        <Input id="e-note" name="note" maxLength={200} defaultValue={entry?.note ?? ""} placeholder="Ej.: turno de la tarde" />
      </Field>
    </>
  );
}

export function NewEntryDialog({ lists }: { lists: Lists }) {
  return (
    <FormDialog
      trigger={
        <Button size="lg" disabled={lists.items.length === 0 || lists.employees.length === 0}>
          <Plus /> Registrar producción
        </Button>
      }
      title="Registrar producción"
      description="La tarifa del catálogo de hoy queda guardada con el registro."
      action={saveEntry}
    >
      {({ errors, pending }) => (
        <>
          <EntryFields lists={lists} errors={errors} />
          <SubmitButton pending={pending} className="w-full">
            Guardar
          </SubmitButton>
        </>
      )}
    </FormDialog>
  );
}

export function EntryActions({ entry, lists, label }: { entry: Entry; lists: Lists; label: string }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  return (
    <div className="flex justify-end gap-1">
      <Button variant="ghost" size="icon-sm" aria-label={`Editar ${label}`} onClick={() => setOpen(true)}>
        <Pencil />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`Eliminar ${label}`}
        disabled={pending}
        onClick={async () =>
          (await askConfirm(`¿Eliminar ${label}?`)) &&
          start(async () => {
            const r = await deleteEntry(entry.id);
            if (r?.ok) toast.success(r.message ?? "Eliminado");
            else if (r && !r.ok) toast.error(r.error);
          })
        }
      >
        <Trash2 />
      </Button>
      <FormDialog open={open} onOpenChange={setOpen} title="Editar registro" action={saveEntry}>
        {({ errors, pending: p }) => (
          <>
            <EntryFields entry={entry} lists={lists} errors={errors} />
            <SubmitButton pending={p} className="w-full">
              Guardar cambios
            </SubmitButton>
          </>
        )}
      </FormDialog>
    </div>
  );
}
