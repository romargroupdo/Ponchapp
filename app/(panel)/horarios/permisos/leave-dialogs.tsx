"use client";

import { useState, useTransition } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Field, NativeSelect, SubmitButton } from "@/components/forms";
import { FormDialog } from "@/components/form-dialog";
import { askConfirm } from "@/components/confirm";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { LEAVE_TYPE_LABEL } from "@/lib/schedules";
import { deleteLeave, saveLeave } from "../actions";

type Employee = { id: string; name: string };
export type Leave = {
  id: string;
  employee_id: string;
  type: string;
  start_date: string;
  end_date: string;
  paid: boolean;
  note: string | null;
};

function LeaveFields({ employees, leave, today, errors }: { employees: Employee[]; leave?: Leave; today: string; errors: Record<string, string[] | undefined> }) {
  return (
    <>
      {leave && <input type="hidden" name="id" value={leave.id} />}
      <Field label="Empleado" htmlFor="l-emp" error={errors.employeeId}>
        <NativeSelect id="l-emp" name="employeeId" defaultValue={leave?.employee_id ?? ""}>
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
      <Field label="Tipo" htmlFor="l-type" error={errors.type}>
        <NativeSelect id="l-type" name="type" defaultValue={leave?.type ?? "permission"}>
          {Object.entries(LEAVE_TYPE_LABEL).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Desde" htmlFor="l-start" error={errors.startDate}>
          <Input id="l-start" name="startDate" type="date" defaultValue={leave?.start_date ?? today} />
        </Field>
        <Field label="Hasta (incluido)" htmlFor="l-end" error={errors.endDate}>
          <Input id="l-end" name="endDate" type="date" defaultValue={leave?.end_date ?? today} />
        </Field>
      </div>
      <label className="flex items-center gap-2 text-sm font-semibold">
        <input type="checkbox" name="paid" defaultChecked={leave?.paid ?? true} className="size-4" />
        Con disfrute de salario (pagado)
      </label>
      <Field label="Nota (opcional)" htmlFor="l-note" error={errors.note}>
        <Textarea id="l-note" name="note" rows={2} maxLength={300} defaultValue={leave?.note ?? ""} placeholder="Ej.: cita médica, certificado entregado" />
      </Field>
    </>
  );
}

export function NewLeaveDialog({ employees, today }: { employees: Employee[]; today: string }) {
  return (
    <FormDialog
      trigger={
        <Button size="lg" disabled={employees.length === 0}>
          <Plus /> Registrar permiso
        </Button>
      }
      title="Registrar permiso"
      description="Los días del permiso aparecen como excusados (azul) en lugar de ausencias."
      action={saveLeave}
    >
      {({ errors, pending }) => (
        <>
          <LeaveFields employees={employees} today={today} errors={errors} />
          <SubmitButton pending={pending} className="w-full">
            Guardar
          </SubmitButton>
        </>
      )}
    </FormDialog>
  );
}

export function LeaveActions({ leave, employees, today }: { leave: Leave; employees: Employee[]; today: string }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  return (
    <div className="flex justify-end gap-1">
      <Button variant="ghost" size="icon-sm" aria-label="Editar permiso" onClick={() => setOpen(true)}>
        <Pencil />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Eliminar permiso"
        disabled={pending}
        onClick={async () => {
          if (!(await askConfirm("¿Eliminar este permiso? Esos días volverán a contar como ausencias si no hay ponches."))) return;
          start(async () => {
            const r = await deleteLeave(leave.id);
            if (r?.ok) toast.success(r.message ?? "Listo");
            else if (r) toast.error(r.error);
          });
        }}
      >
        <Trash2 />
      </Button>
      <FormDialog open={open} onOpenChange={setOpen} title="Editar permiso" action={saveLeave}>
        {({ errors, pending: p }) => (
          <>
            <LeaveFields employees={employees} leave={leave} today={today} errors={errors} />
            <SubmitButton pending={p} className="w-full">
              Guardar cambios
            </SubmitButton>
          </>
        )}
      </FormDialog>
    </div>
  );
}
