"use client";

import { useTransition } from "react";
import { Plus } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { saveCatalogItem, toggleCatalogItem } from "../actions";

type Item = { id: string; name: string; active: boolean };

export function CatalogList({ kind, items }: { kind: "departments" | "positions"; items: Item[] }) {
  const [, start] = useTransition();
  return (
    <div className="space-y-4">
      <ActionForm action={saveCatalogItem.bind(null, kind)} resetOnSuccess className="flex gap-2">
        {({ errors, pending }) => (
          <>
            <div className="flex-1">
              <Input name="name" placeholder={kind === "departments" ? "Nuevo departamento" : "Nuevo puesto"} aria-invalid={!!errors.name} />
              {errors.name && <p className="mt-1 text-sm font-semibold text-status-absent">{errors.name[0]}</p>}
            </div>
            <SubmitButton pending={pending} size="default">
              <Plus /> Agregar
            </SubmitButton>
          </>
        )}
      </ActionForm>
      <ul className="divide-y divide-brand-line">
        {items.map((i) => (
          <li key={i.id} className="flex items-center justify-between py-2.5">
            <span className={cn("font-semibold", !i.active && "text-brand-muted line-through")}>{i.name}</span>
            <Switch
              defaultChecked={i.active}
              aria-label={`Activar ${i.name}`}
              onCheckedChange={(v) => start(() => toggleCatalogItem(kind, i.id, v))}
            />
          </li>
        ))}
        {items.length === 0 && <li className="py-4 text-sm text-brand-muted">Sin registros todavía.</li>}
      </ul>
    </div>
  );
}
