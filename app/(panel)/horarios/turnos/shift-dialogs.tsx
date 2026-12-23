"use client";

import { useState, useTransition } from "react";
import { MoreHorizontal, Pencil, Plus, Power, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Field, NativeSelect, SubmitButton } from "@/components/forms";
import { FormDialog } from "@/components/form-dialog";
import { askConfirm } from "@/components/confirm";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { SHIFT_COLOR_CLASS, WEEKDAYS } from "@/lib/schedules";
import { deleteShift, saveShift, toggleShift } from "../actions";

type Shift = {
  id: string;
  name: string;
  start_time: string;
  end_time: string;
  days_of_week: number[];
  late_tolerance_min: number;
  early_leave_tolerance_min: number;
  lunch_minutes: number;
  lunch_paid: boolean;
  color: string;
  active: boolean;
};

/** Días como botones que se encienden (checkboxes reales, para que viajen en el formulario) */
export function DayToggles({ name = "days", defaultValue }: { name?: string; defaultValue: number[] }) {
  return (
    <div className="flex flex-wrap gap-2">
      {WEEKDAYS.map((d) => (
        <label key={d.value} className="cursor-pointer">
          <input type="checkbox" name={name} value={d.value} defaultChecked={defaultValue.includes(d.value)} className="peer sr-only" />
          <span
            title={d.label}
            className="grid size-11 place-items-center rounded-xl border border-brand-line bg-brand-navy/60 text-sm font-black text-brand-muted transition peer-checked:border-brand-yellow peer-checked:bg-brand-yellow peer-checked:text-brand-navy peer-focus-visible:ring-3 peer-focus-visible:ring-ring/40"
          >
            {d.short}
          </span>
        </label>
      ))}
    </div>
  );
}

function ShiftFields({ shift, errors }: { shift?: Shift; errors: Record<string, string[] | undefined> }) {
  const t = (v?: string) => v?.slice(0, 5);
  return (
    <>
      {shift && <input type="hidden" name="id" value={shift.id} />}
      <Field label="Nombre" htmlFor="s-name" error={errors.name}>
        <Input id="s-name" name="name" defaultValue={shift?.name} placeholder="Diurno" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Entrada" htmlFor="s-start" error={errors.startTime}>
          <Input id="s-start" name="startTime" type="time" defaultValue={t(shift?.start_time) ?? "08:00"} />
        </Field>
        <Field label="Salida" htmlFor="s-end" error={errors.endTime}>
          <Input id="s-end" name="endTime" type="time" defaultValue={t(shift?.end_time) ?? "17:00"} />
        </Field>
      </div>
      <Field label="Días de trabajo" error={errors.days} hint="Los días sin marcar son de descanso.">
        <DayToggles defaultValue={shift?.days_of_week ?? [1, 2, 3, 4, 5]} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Tolerancia de entrada (min)" htmlFor="s-late" error={errors.lateToleranceMin} hint="Llegar dentro de este margen no es tardanza.">
          <Input id="s-late" name="lateToleranceMin" type="number" min={0} max={120} inputMode="numeric" defaultValue={shift?.late_tolerance_min ?? 10} />
        </Field>
        <Field label="Tolerancia de salida (min)" htmlFor="s-early" error={errors.earlyLeaveToleranceMin}>
          <Input id="s-early" name="earlyLeaveToleranceMin" type="number" min={0} max={120} inputMode="numeric" defaultValue={shift?.early_leave_tolerance_min ?? 10} />
        </Field>
      </div>
      <div className="grid grid-cols-2 items-end gap-3">
        <Field label="Almuerzo (min)" htmlFor="s-lunch" error={errors.lunchMinutes}>
          <Input id="s-lunch" name="lunchMinutes" type="number" min={0} max={180} inputMode="numeric" defaultValue={shift?.lunch_minutes ?? 60} />
        </Field>
        <label className="flex h-10 items-center gap-2 text-sm font-semibold">
          <input type="checkbox" name="lunchPaid" defaultChecked={shift?.lunch_paid ?? false} className="size-4" />
          Almuerzo pagado
        </label>
      </div>
      <Field label="Color" htmlFor="s-color">
        <NativeSelect id="s-color" name="color" defaultValue={shift?.color ?? "yellow"}>
          {Object.entries(SHIFT_COLOR_CLASS).map(([k, v]) => (
            <option key={k} value={k}>
              {v.label}
            </option>
          ))}
        </NativeSelect>
      </Field>
    </>
  );
}

export function ShiftDialog() {
  return (
    <FormDialog
      trigger={
        <Button size="lg">
          <Plus /> Nuevo turno
        </Button>
      }
      title="Nuevo turno"
      description="Si la salida es antes que la entrada (p. ej. 10:00 PM a 6:00 AM), el turno cruza la medianoche y cuenta para el día en que empieza."
      action={saveShift}
    >
      {({ errors, pending }) => (
        <>
          <ShiftFields errors={errors} />
          <SubmitButton pending={pending} className="w-full">
            Crear turno
          </SubmitButton>
        </>
      )}
    </FormDialog>
  );
}

export function ShiftMenu({ shift }: { shift: Shift }) {
  const [editOpen, setEditOpen] = useState(false);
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
          <Button variant="ghost" size="icon-sm" aria-label={`Opciones de ${shift.name}`} disabled={pending}>
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setEditOpen(true)}>
            <Pencil /> Editar
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => run(() => toggleShift(shift.id, !shift.active))}>
            <Power /> {shift.active ? "Desactivar" : "Activar"}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            onSelect={async () => {
              if ((await askConfirm(`¿Eliminar el turno "${shift.name}"?`))) run(() => deleteShift(shift.id));
            }}
          >
            <Trash2 /> Eliminar
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <FormDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        title="Editar turno"
        description="Los cambios se aplican a las últimas 2 semanas de asistencia de quienes tienen este turno (los días ya incluidos en una nómina aprobada no cambian)."
        action={saveShift}
      >
        {({ errors, pending: p }) => (
          <>
            <ShiftFields shift={shift} errors={errors} />
            <SubmitButton pending={p} className="w-full">
              Guardar cambios
            </SubmitButton>
          </>
        )}
      </FormDialog>
    </>
  );
}
