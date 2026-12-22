import { AlertTriangle } from "lucide-react";
import { requireAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { rulesFromRows, type LaborRuleKey } from "@/lib/engine/rules";
import { RulesForm } from "./rules-form";

export default async function LaborRulesPage() {
  const ctx = await requireAdmin();
  const supabase = await createClient();
  const { data } = await supabase
    .from("labor_rules")
    .select("key, value, description, legal_reference, verified")
    .eq("company_id", ctx.company.id);
  const rows = data ?? [];
  const { rules, invalid } = rulesFromRows(rows);
  const meta = Object.fromEntries(rows.map((r) => [r.key, { description: r.description, legal_reference: r.legal_reference, verified: r.verified }])) as Partial<
    Record<LaborRuleKey, { description: string; legal_reference: string | null; verified: boolean }>
  >;
  const pending = rows.filter((r) => !r.verified).length;

  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-sm text-brand-muted">
        Estas reglas deciden cómo se cuentan las horas normales, extras, nocturnas, de feriado y de descanso. Vienen con los valores del Código de Trabajo dominicano como punto de partida.
      </p>
      {pending > 0 && (
        <p className="flex items-start gap-2 rounded-2xl bg-status-late/10 p-4 text-sm text-status-late">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span>
            Hay <b>{pending} regla{pending === 1 ? "" : "s"} sin verificar</b>. Revísalas con tu contador o asesor laboral y marca cada una cuando confirmes que es correcta para tu empresa.
          </span>
        </p>
      )}
      {invalid.length > 0 && (
        <p className="rounded-2xl bg-status-absent/10 p-4 text-sm text-status-absent">
          Algunas reglas guardadas tienen un formato inválido y se está usando su valor por defecto: {invalid.join(", ")}.
        </p>
      )}
      <RulesForm rules={rules} meta={meta} />
    </div>
  );
}
