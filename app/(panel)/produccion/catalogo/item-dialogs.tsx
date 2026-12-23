"use client";

import { useState, useTransition } from "react";
import { MoreHorizontal, Pencil, Plus, Power, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Field, SubmitButton } from "@/components/forms";
import { FormDialog } from "@/components/form-dialog";
import { askConfirm } from "@/components/confirm";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { deleteItem, saveItem, toggleItem } from "../actions";

type Item = { id: string; code: string; name: string; unit: string; rate_per_unit: number; active: boolean };

function ItemFields({ item, errors }: { item?: Item; errors: Record<string, string[] | undefined> }) {
  return (
    <>
      {item && <input type="hidden" name="id" value={item.id} />}
      <div className="grid grid-cols-[1fr_2fr] gap-3">
        <Field label="Código" htmlFor="i-code" error={errors.code} hint="Se usa en el CSV.">
          <Input id="i-code" name="code" defaultValue={item?.code} placeholder="CAJA" className="uppercase" maxLength={20} />
        </Field>
        <Field label="Nombre" htmlFor="i-name" error={errors.name}>
          <Input id="i-name" name="name" defaultValue={item?.name} placeholder="Caja empacada" />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Unidad" htmlFor="i-unit" error={errors.unit}>
          <Input id="i-unit" name="unit" defaultValue={item?.unit ?? "unidad"} placeholder="caja, saco, docena…" />
        </Field>
        <Field label="Tarifa por unidad (RD$)" htmlFor="i-rate" error={errors.ratePerUnit}>
          <Input id="i-rate" name="ratePerUnit" type="number" step="0.0001" min={0} inputMode="decimal" defaultValue={item?.rate_per_unit ?? ""} />
        </Field>
      </div>
    </>
  );
}

export function NewItemDialog() {
  return (
    <FormDialog
      trigger={
        <Button size="lg">
          <Plus /> Nuevo producto
        </Button>
      }
      title="Nuevo producto o tarea"
      description="Lo que se paga por unidad producida. La tarifa queda congelada en cada registro."
      action={saveItem}
    >
      {({ errors, pending }) => (
        <>
          <ItemFields errors={errors} />
          <SubmitButton pending={pending} className="w-full">
            Crear producto
          </SubmitButton>
        </>
      )}
    </FormDialog>
  );
}

export function ItemMenu({ item }: { item: Item }) {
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
          <Button variant="ghost" size="icon-sm" aria-label={`Opciones de ${item.name}`} disabled={pending}>
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setOpen(true)}>
            <Pencil /> Editar
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => run(() => toggleItem(item.id, !item.active))}>
            <Power /> {item.active ? "Desactivar" : "Activar"}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={async () => (await askConfirm(`¿Eliminar "${item.name}"?`)) && run(() => deleteItem(item.id))}>
            <Trash2 /> Eliminar
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <FormDialog
        open={open}
        onOpenChange={setOpen}
        title="Editar producto"
        description="Cambiar la tarifa solo afecta los registros nuevos; lo ya registrado conserva su tarifa."
        action={saveItem}
      >
        {({ errors, pending: p }) => (
          <>
            <ItemFields item={item} errors={errors} />
            <SubmitButton pending={p} className="w-full">
              Guardar cambios
            </SubmitButton>
          </>
        )}
      </FormDialog>
    </>
  );
}
