"use client";

import { useState, useTransition } from "react";
import { MoreHorizontal, Pause, Pencil, Play, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Field, NativeSelect, SubmitButton } from "@/components/forms";
import { FormDialog } from "@/components/form-dialog";
import { askConfirm } from "@/components/confirm";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { deleteGoal, saveGoal, toggleGoal } from "../actions";

type Option = { id: string; name: string };
export type Goal = {
  id: string;
  item_id: string;
  employee_id: string | null;
  department_id: string | null;
  daily_target_qty: number;
  bonus_type: "fixed" | "percent";
  bonus_value: number;
  valid_from: string;
  valid_to: string | null;
  active: boolean;
};
type Lists = { items: (Option & { unit: string })[]; departments: Option[]; employees: Option[]; today: string };

function GoalFields({ goal, lists, errors }: { goal?: Goal; lists: Lists; errors: Record<string, string[] | undefined> }) {
  const [scope, setScope] = useState(goal?.employee_id ? "employee" : goal?.department_id ? "department" : "all");
  const [bonusType, setBonusType] = useState(goal?.bonus_type ?? "fixed");
  return (
    <>
      {goal && <input type="hidden" name="id" value={goal.id} />}
      <Field label="Producto" htmlFor="g-item" error={errors.itemId}>
        <NativeSelect id="g-item" name="itemId" defaultValue={goal?.item_id ?? ""}>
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
      <Field label="Aplica a" htmlFor="g-scope" error={errors.scope} hint="La meta más específica gana: empleado → departamento → todos.">
        <NativeSelect id="g-scope" name="scope" value={scope} onChange={(e) => setScope(e.target.value)}>
          <option value="all">Todos los empleados</option>
          <option value="department">Un departamento</option>
          <option value="employee">Un empleado</option>
        </NativeSelect>
      </Field>
      {scope === "department" && (
        <Field label="Departamento" htmlFor="g-dept" error={errors.departmentId}>
          <NativeSelect id="g-dept" name="departmentId" defaultValue={goal?.department_id ?? ""}>
            <option value="" disabled>
              Elige…
            </option>
            {lists.departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
      )}
      {scope === "employee" && (
        <Field label="Empleado" htmlFor="g-emp" error={errors.employeeId}>
          <NativeSelect id="g-emp" name="employeeId" defaultValue={goal?.employee_id ?? ""}>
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
      )}
      <Field label="Meta diaria (unidades)" htmlFor="g-target" error={errors.dailyTargetQty}>
        <Input id="g-target" name="dailyTargetQty" type="number" step="0.01" min={0} inputMode="decimal" defaultValue={goal?.daily_target_qty ?? ""} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Tipo de bono" htmlFor="g-btype" error={errors.bonusType}>
          <NativeSelect id="g-btype" name="bonusType" value={bonusType} onChange={(e) => setBonusType(e.target.value as "fixed" | "percent")}>
            <option value="fixed">Monto fijo por día</option>
            <option value="percent">% de lo producido</option>
          </NativeSelect>
        </Field>
        <Field label={bonusType === "fixed" ? "Bono (RD$ por día)" : "Bono (%)"} htmlFor="g-bvalue" error={errors.bonusValue}>
          <Input id="g-bvalue" name="bonusValue" type="number" step="0.01" min={0} inputMode="decimal" defaultValue={goal?.bonus_value ?? ""} />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Desde" htmlFor="g-from" error={errors.validFrom}>
          <Input id="g-from" name="validFrom" type="date" defaultValue={goal?.valid_from ?? lists.today} />
        </Field>
        <Field label="Hasta (opcional)" htmlFor="g-to" error={errors.validTo}>
          <Input id="g-to" name="validTo" type="date" defaultValue={goal?.valid_to ?? ""} />
        </Field>
      </div>
      <p className="text-xs text-brand-muted">El bono se gana cada día que el empleado alcanza la meta de ese producto.</p>
    </>
  );
}

export function NewGoalDialog({ lists }: { lists: Lists }) {
  return (
    <FormDialog
      trigger={
        <Button size="lg" disabled={lists.items.length === 0}>
          <Plus /> Nueva meta
        </Button>
      }
      title="Nueva meta de producción"
      action={saveGoal}
    >
      {({ errors, pending }) => (
        <>
          <GoalFields lists={lists} errors={errors} />
          <SubmitButton pending={pending} className="w-full">
            Crear meta
          </SubmitButton>
        </>
      )}
    </FormDialog>
  );
}

export function GoalMenu({ goal, lists }: { goal: Goal; lists: Lists }) {
  const [open, setOpen] = useState(false);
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
          <Button variant="ghost" size="icon-sm" aria-label="Opciones de la meta" disabled={pending}>
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setOpen(true)}>
            <Pencil /> Editar
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => run(() => toggleGoal(goal.id, !goal.active))}>
            {goal.active ? <Pause /> : <Play />} {goal.active ? "Pausar" : "Reanudar"}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={async () => (await askConfirm("¿Eliminar esta meta? Los bonos ya calculados en nóminas aprobadas no cambian.")) && run(() => deleteGoal(goal.id))}>
            <Trash2 /> Eliminar
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <FormDialog open={open} onOpenChange={setOpen} title="Editar meta" action={saveGoal}>
        {({ errors, pending: p }) => (
          <>
            <GoalFields goal={goal} lists={lists} errors={errors} />
            <SubmitButton pending={p} className="w-full">
              Guardar cambios
            </SubmitButton>
          </>
        )}
      </FormDialog>
    </>
  );
}
