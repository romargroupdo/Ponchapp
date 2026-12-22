"use client";

import { Pencil, Plus } from "lucide-react";
import { FormDialog } from "@/components/form-dialog";
import { Field, NativeSelect, SubmitButton } from "@/components/forms";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { saveBranch } from "../actions";

type Branch = { id: string; name: string; address: string | null; phone: string | null; active: boolean };

export function BranchDialog({ branch }: { branch?: Branch }) {
  return (
    <FormDialog
      title={branch ? "Editar sucursal" : "Nueva sucursal"}
      action={saveBranch}
      trigger={
        branch ? (
          <Button variant="secondary" size="sm">
            <Pencil /> Editar
          </Button>
        ) : (
          <Button size="lg">
            <Plus /> Nueva sucursal
          </Button>
        )
      }
    >
      {({ errors, pending }) => (
        <>
          {branch && <input type="hidden" name="id" value={branch.id} />}
          <Field label="Nombre" htmlFor="b-name" error={errors.name}>
            <Input id="b-name" name="name" defaultValue={branch?.name} />
          </Field>
          <Field label="Dirección" htmlFor="b-address" error={errors.address}>
            <Input id="b-address" name="address" defaultValue={branch?.address ?? ""} />
          </Field>
          <Field label="Teléfono" htmlFor="b-phone" error={errors.phone}>
            <Input id="b-phone" name="phone" defaultValue={branch?.phone ?? ""} />
          </Field>
          {branch && (
            <Field label="Estado" htmlFor="b-active">
              <NativeSelect id="b-active" name="active" defaultValue={String(branch.active)}>
                <option value="true">Activa</option>
                <option value="false">Inactiva</option>
              </NativeSelect>
            </Field>
          )}
          <SubmitButton pending={pending} className="w-full">
            Guardar
          </SubmitButton>
        </>
      )}
    </FormDialog>
  );
}
