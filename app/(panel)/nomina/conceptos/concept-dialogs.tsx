"use client";

import { useState, useTransition } from "react";
import { MoreHorizontal, Pencil, Plus, Power, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Field, NativeSelect, SubmitButton } from "@/components/forms";
import { FormDialog } from "@/components/form-dialog";
import { askConfirm } from "@/components/confirm";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { deleteEmployeeConcept, saveConcept, saveEmployeeConcept, toggleConcept } from "../actions";

export type Concept = { id: string; code: string; name: string; kind: "income" | "deduction"; affects_tss: boolean; affects_isr: boolean; active: boolean };
type Option = { id: string; name: string };

function ConceptFields({ concept, errors }: { concept?: Concept; errors: Record<string, string[] | undefined> }) {
  const [kind, setKind] = useState<string>(concept?.kind ?? "income");
  return (
    <>
      {concept && <input type="hidden" name="id" value={concept.id} />}
      <div className="grid grid-cols-[1fr_2fr] gap-3">
        <Field label="Código" htmlFor="c-code" error={errors.code}>
          <Input id="c-code" name="code" defaultValue={concept?.code} maxLength={20} className="uppercase" placeholder="COOP" />
        </Field>
        <Field label="Nombre" htmlFor="c-name" error={errors.name}>
          <Input id="c-name" name="name" defaultValue={concept?.name} maxLength={60} placeholder="Cooperativa" />
        </Field>
      </div>
      <Field label="Tipo" htmlFor="c-kind" error={errors.kind}>
        <NativeSelect id="c-kind" name="kind" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="income">Ingreso (suma al bruto)</option>
          <option value="deduction">Descuento (resta del neto)</option>
        </NativeSelect>
      </Field>
      {kind === "income" && (
        <div className="flex flex-wrap gap-4 text-sm font-semibold">
          <label className="flex items-center gap-2">
            <input type="checkbox" name="affectsTss" defaultChecked={concept?.affects_tss ?? true} className="size-4" /> Cotiza a la TSS
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" name="affectsIsr" defaultChecked={concept?.affects_isr ?? true} className="size-4" /> Paga ISR
          </label>
        </div>
      )}
    </>
  );
}

export function NewConceptDialog() {
  return (
    <FormDialog
      trigger={
        <Button variant="outline">
          <Plus /> Nuevo concepto
        </Button>
      }
      title="Nuevo concepto"
      description="Ingresos o descuentos que se repiten (incentivo, cooperativa, seguro complementario…)."
      action={saveConcept}
    >
      {({ errors, pending }) => (
        <>
          <ConceptFields errors={errors} />
          <SubmitButton pending={pending} className="w-full">
            Crear
          </SubmitButton>
        </>
      )}
    </FormDialog>
  );
}

export function ConceptMenu({ concept }: { concept: Concept }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={`Opciones de ${concept.name}`} disabled={pending}>
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setOpen(true)}>
            <Pencil /> Editar
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() =>
              start(async () => {
                const r = await toggleConcept(concept.id, !concept.active);
                if (r?.ok) toast.success(r.message ?? "Listo");
                else if (r && !r.ok) toast.error(r.error);
              })
            }
          >
            <Power /> {concept.active ? "Desactivar" : "Activar"}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <FormDialog open={open} onOpenChange={setOpen} title="Editar concepto" action={saveConcept}>
        {({ errors, pending: p }) => (
          <>
            <ConceptFields concept={concept} errors={errors} />
            <SubmitButton pending={p} className="w-full">
              Guardar
            </SubmitButton>
          </>
        )}
      </FormDialog>
    </>
  );
}

export function AssignConceptDialog({ employees, concepts, today }: { employees: Option[]; concepts: (Option & { kind: string })[]; today: string }) {
  return (
    <FormDialog
      trigger={
        <Button size="lg" disabled={concepts.length === 0}>
          <Plus /> Asignar a un empleado
        </Button>
      }
      title="Ingreso o descuento recurrente"
      description="Se aplica en cada nómina mientras esté vigente."
      action={saveEmployeeConcept}
    >
      {({ errors, pending }) => (
        <>
          <Field label="Empleado" htmlFor="ec-emp" error={errors.employeeId}>
            <NativeSelect id="ec-emp" name="employeeId" defaultValue="">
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
          <Field label="Concepto" htmlFor="ec-concept" error={errors.conceptId}>
            <NativeSelect id="ec-concept" name="conceptId" defaultValue="">
              <option value="" disabled>
                Elige…
              </option>
              {concepts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.kind === "income" ? "ingreso" : "descuento"})
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Monto por nómina (RD$)" htmlFor="ec-amount" error={errors.amount}>
            <Input id="ec-amount" name="amount" type="number" step="0.01" min={0} inputMode="decimal" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Desde" htmlFor="ec-from" error={errors.validFrom}>
              <Input id="ec-from" name="validFrom" type="date" defaultValue={today} />
            </Field>
            <Field label="Hasta (opcional)" htmlFor="ec-to" error={errors.validTo}>
              <Input id="ec-to" name="validTo" type="date" />
            </Field>
          </div>
          <SubmitButton pending={pending} className="w-full">
            Asignar
          </SubmitButton>
        </>
      )}
    </FormDialog>
  );
}

export function DeleteAssignmentButton({ id, label }: { id: string; label: string }) {
  const [pending, start] = useTransition();
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={`Quitar ${label}`}
      disabled={pending}
      onClick={async () =>
        (await askConfirm(`¿Quitar ${label}? Las nóminas aprobadas no cambian.`)) &&
        start(async () => {
          const r = await deleteEmployeeConcept(id);
          if (r?.ok) toast.success(r.message ?? "Listo");
          else if (r && !r.ok) toast.error(r.error);
        })
      }
    >
      <Trash2 />
    </Button>
  );
}
