"use client";

import type { ReactNode } from "react";
import { ActionForm, Field, NativeSelect, SubmitButton } from "@/components/forms";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Chip } from "@/components/brand/status";
import type { LaborRuleKey, LaborRules } from "@/lib/engine/rules";
import { saveLaborRules } from "./actions";

type Meta = { description: string; legal_reference: string | null; verified: boolean };

function RuleCard({ k, meta, title, children }: { k: LaborRuleKey; meta?: Meta; title: string; children: ReactNode }) {
  return (
    <Card className="rounded-3xl">
      <CardContent className="space-y-3 p-6">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h3 className="font-heading text-lg font-black">{title}</h3>
          {meta?.verified ? <Chip tone="good">Verificada</Chip> : <Chip tone="warn">Sin verificar</Chip>}
        </div>
        {meta && <p className="text-sm text-brand-muted">{meta.description}</p>}
        {children}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-brand-line pt-3">
          <span className="text-xs font-bold text-brand-label">{meta?.legal_reference ?? ""}</span>
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input type="checkbox" name={`verified_${k}`} defaultChecked={meta?.verified ?? false} className="size-4" />
            La revisé y es correcta
          </label>
        </div>
      </CardContent>
    </Card>
  );
}

const n = (props: React.ComponentProps<typeof Input>) => <Input type="number" inputMode="decimal" step="any" {...props} />;

export function RulesForm({ rules, meta }: { rules: LaborRules; meta: Partial<Record<LaborRuleKey, Meta>> }) {
  return (
    <ActionForm action={saveLaborRules} className="space-y-4">
      {({ errors, pending }) => (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            <RuleCard k="weekly_max_hours" meta={meta.weekly_max_hours} title="Jornada semanal">
              <Field label="Horas por semana" htmlFor="r-week" error={errors.weekly_max_hours}>
                {n({ id: "r-week", name: "weekly_max_hours", defaultValue: rules.weekly_max_hours, min: 1, max: 84 })}
              </Field>
            </RuleCard>
            <RuleCard k="daily_max_hours" meta={meta.daily_max_hours} title="Jornada diaria">
              <Field label="Horas por día" htmlFor="r-day" error={errors.daily_max_hours}>
                {n({ id: "r-day", name: "daily_max_hours", defaultValue: rules.daily_max_hours, min: 1, max: 24 })}
              </Field>
            </RuleCard>
            <RuleCard k="overtime_basis" meta={meta.overtime_basis} title="Base de horas extra">
              <Field label="Se paga extra por" htmlFor="r-basis" error={errors.overtime_basis}>
                <NativeSelect id="r-basis" name="overtime_basis" defaultValue={rules.overtime_basis}>
                  <option value="weekly">Lo que pase de la jornada semanal</option>
                  <option value="daily_and_weekly">Lo que pase de la jornada diaria o de la semanal</option>
                </NativeSelect>
              </Field>
            </RuleCard>
            <RuleCard k="overtime_tiers" meta={meta.overtime_tiers} title="Tramos de horas extra">
              <div className="grid grid-cols-2 gap-3">
                <Field label="Tramo 1: hasta cuántas horas a la semana" htmlFor="r-t1" error={errors.tier1_up_to} className="col-span-2">
                  {n({ id: "r-t1", name: "tier1_up_to", defaultValue: rules.overtime_tiers[0].up_to_hours })}
                </Field>
                <Field label="Recargo tramo 1 (%)" htmlFor="r-t1p" error={errors.tier1_pct}>
                  {n({ id: "r-t1p", name: "tier1_pct", defaultValue: rules.overtime_tiers[0].pct })}
                </Field>
                <Field label="Recargo después (%)" htmlFor="r-t2p" error={errors.tier2_pct}>
                  {n({ id: "r-t2p", name: "tier2_pct", defaultValue: rules.overtime_tiers[1].pct })}
                </Field>
              </div>
            </RuleCard>
            <RuleCard k="night_window" meta={meta.night_window} title="Horario nocturno">
              <div className="grid grid-cols-2 gap-3">
                <Field label="Desde" htmlFor="r-ns" error={errors.night_start}>
                  <Input id="r-ns" name="night_start" type="time" defaultValue={rules.night_window.start} />
                </Field>
                <Field label="Hasta" htmlFor="r-ne" error={errors.night_end}>
                  <Input id="r-ne" name="night_end" type="time" defaultValue={rules.night_window.end} />
                </Field>
              </div>
            </RuleCard>
            <RuleCard k="night_surcharge_pct" meta={meta.night_surcharge_pct} title="Recargo nocturno">
              <Field label="Recargo (%)" htmlFor="r-np" error={errors.night_surcharge_pct}>
                {n({ id: "r-np", name: "night_surcharge_pct", defaultValue: rules.night_surcharge_pct })}
              </Field>
            </RuleCard>
            <RuleCard k="holiday_surcharge_pct" meta={meta.holiday_surcharge_pct} title="Recargo por feriado">
              <Field label="Recargo (%)" htmlFor="r-hp" error={errors.holiday_surcharge_pct}>
                {n({ id: "r-hp", name: "holiday_surcharge_pct", defaultValue: rules.holiday_surcharge_pct })}
              </Field>
            </RuleCard>
            <RuleCard k="rest_day_surcharge_pct" meta={meta.rest_day_surcharge_pct} title="Recargo por día de descanso">
              <Field label="Recargo (%)" htmlFor="r-rp" error={errors.rest_day_surcharge_pct}>
                {n({ id: "r-rp", name: "rest_day_surcharge_pct", defaultValue: rules.rest_day_surcharge_pct })}
              </Field>
            </RuleCard>
            <RuleCard k="auto_lunch_after_hours" meta={meta.auto_lunch_after_hours} title="Almuerzo no ponchado">
              <Field label="Descontar si trabajó al menos (h)" htmlFor="r-al" error={errors.auto_lunch_after_hours}>
                {n({ id: "r-al", name: "auto_lunch_after_hours", defaultValue: rules.auto_lunch_after_hours, min: 0, max: 24 })}
              </Field>
            </RuleCard>
            <RuleCard k="week_start" meta={meta.week_start} title="Inicio de la semana">
              <Field label="La semana empieza el" htmlFor="r-ws" error={errors.week_start}>
                <NativeSelect id="r-ws" name="week_start" defaultValue={String(rules.week_start)}>
                  <option value="1">Lunes</option>
                  <option value="0">Domingo</option>
                </NativeSelect>
              </Field>
            </RuleCard>
          </div>
          <h2 className="label-caps pt-4">Nómina: Seguridad Social e ISR</h2>
          <div className="grid gap-4 lg:grid-cols-2">
            <RuleCard k="tss_rates" meta={meta.tss_rates} title="Aportes del empleado a la TSS">
              <div className="grid grid-cols-2 gap-3">
                <Field label="SFS (%)" htmlFor="r-sfs" error={errors.sfs_pct}>
                  {n({ id: "r-sfs", name: "sfs_pct", defaultValue: rules.tss_rates.sfs_pct, min: 0, max: 20 })}
                </Field>
                <Field label="AFP (%)" htmlFor="r-afp" error={errors.afp_pct}>
                  {n({ id: "r-afp", name: "afp_pct", defaultValue: rules.tss_rates.afp_pct, min: 0, max: 20 })}
                </Field>
              </div>
            </RuleCard>
            <RuleCard k="tss_caps_monthly" meta={meta.tss_caps_monthly} title="Topes del salario cotizable">
              <div className="grid grid-cols-2 gap-3">
                <Field label="Tope SFS (RD$ al mes)" htmlFor="r-capsfs" error={errors.cap_sfs}>
                  {n({ id: "r-capsfs", name: "cap_sfs", defaultValue: rules.tss_caps_monthly.sfs, min: 0 })}
                </Field>
                <Field label="Tope AFP (RD$ al mes)" htmlFor="r-capafp" error={errors.cap_afp}>
                  {n({ id: "r-capafp", name: "cap_afp", defaultValue: rules.tss_caps_monthly.afp, min: 0 })}
                </Field>
              </div>
            </RuleCard>
            <RuleCard k="isr_annual_scale" meta={meta.isr_annual_scale} title="Escala anual del ISR">
              <div className="space-y-2">
                {rules.isr_annual_scale.map((t, i) => (
                  <div key={i} className="grid grid-cols-[2fr_1fr] gap-3">
                    {t.up_to === null ? (
                      <p className="self-end pb-2 text-sm text-brand-muted">Lo que pase del último tope</p>
                    ) : (
                      <Field label={`Tramo ${i + 1}: hasta (RD$ al año)`} htmlFor={`r-isr${i}`} error={i === 0 ? errors.isr_scale : undefined}>
                        {n({ id: `r-isr${i}`, name: `isr_up_to_${i}`, defaultValue: t.up_to, min: 0 })}
                      </Field>
                    )}
                    <Field label="Tasa (%)" htmlFor={`r-isrp${i}`}>
                      {n({ id: `r-isrp${i}`, name: `isr_pct_${i}`, defaultValue: t.pct, min: 0, max: 100 })}
                    </Field>
                  </div>
                ))}
              </div>
            </RuleCard>
          </div>
          <div className="sticky bottom-4 flex justify-end">
            <SubmitButton pending={pending} className="shadow-xl shadow-black/30">
              Guardar reglas
            </SubmitButton>
          </div>
        </>
      )}
    </ActionForm>
  );
}
