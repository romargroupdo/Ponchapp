"use client";

import { ActionForm, Field, NativeSelect, SubmitButton } from "@/components/forms";
import { Input } from "@/components/ui/input";
import { updateCompany } from "./actions";

type Company = {
  name: string;
  rnc: string | null;
  pay_frequency: "weekly" | "biweekly" | "monthly";
  face_match_threshold: number;
  require_blink: boolean;
  punch_lunch: boolean;
  timezone: string;
  currency: string;
};

function OptionRow({ name, title, description, defaultChecked }: { name: string; title: string; description: string; defaultChecked: boolean }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-2xl bg-white/5 p-4">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="mt-0.5 size-5 shrink-0 accent-brand-yellow" />
      <span>
        <span className="block text-sm font-bold">{title}</span>
        <span className="mt-1 block text-xs text-brand-muted">{description}</span>
      </span>
    </label>
  );
}

export function CompanyForm({ company }: { company: Company }) {
  return (
    <ActionForm action={updateCompany} className="grid gap-5 sm:grid-cols-2">
      {({ errors, pending }) => (
        <>
          <Field label="Nombre" htmlFor="name" error={errors.name} className="sm:col-span-2">
            <Input id="name" name="name" defaultValue={company.name} />
          </Field>
          <Field label="RNC" htmlFor="rnc" error={errors.rnc}>
            <Input id="rnc" name="rnc" defaultValue={company.rnc ?? ""} inputMode="numeric" />
          </Field>
          <Field label="Frecuencia de nómina" htmlFor="payFrequency" error={errors.payFrequency}>
            <NativeSelect id="payFrequency" name="payFrequency" defaultValue={company.pay_frequency}>
              <option value="weekly">Semanal</option>
              <option value="biweekly">Quincenal</option>
              <option value="monthly">Mensual</option>
            </NativeSelect>
          </Field>
          <Field
            label="Umbral de reconocimiento facial"
            htmlFor="faceMatchThreshold"
            error={errors.faceMatchThreshold}
            hint="0.30 a 0.95. Más alto = más estricto (menos falsos positivos, más rechazos). Recomendado: 0.55–0.65."
            className="sm:col-span-2"
          >
            <Input
              id="faceMatchThreshold"
              name="faceMatchThreshold"
              type="number"
              step="0.01"
              min="0.3"
              max="0.95"
              defaultValue={company.face_match_threshold}
            />
          </Field>
          <fieldset className="grid gap-3 sm:col-span-2">
            <legend className="label-caps mb-2 text-xs">Kiosco de ponche</legend>
            <OptionRow
              name="punchLunch"
              title="Ponchar el almuerzo"
              description="Apagado: solo se poncha entrada y salida. El almuerzo no pagado del turno se sigue descontando; si no quieres descuento, pon 0 minutos en el turno."
              defaultChecked={company.punch_lunch}
            />
            <OptionRow
              name="requireBlink"
              title="Pedir parpadeo"
              description="Más seguro contra fotos y videos, pero más lento. Apagado: basta con mirar a la cámara. Los kioscos abiertos lo aplican en un minuto."
              defaultChecked={company.require_blink}
            />
          </fieldset>
          <Field label="Zona horaria" htmlFor="tz">
            <Input id="tz" value={company.timezone} disabled />
          </Field>
          <Field label="Moneda" htmlFor="cur">
            <Input id="cur" value={`${company.currency} (RD$)`} disabled />
          </Field>
          <div className="sm:col-span-2">
            <SubmitButton pending={pending}>Guardar cambios</SubmitButton>
          </div>
        </>
      )}
    </ActionForm>
  );
}
