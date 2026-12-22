import { requireAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatMoney, todayInTz } from "@/lib/format";
import { Card } from "@/components/ui/card";
import { Chip } from "@/components/brand/status";
import { AssignConceptDialog, ConceptMenu, DeleteAssignmentButton, NewConceptDialog, type Concept } from "./concept-dialogs";

export default async function ConceptsPage() {
  const ctx = await requireAdmin();
  const supabase = await createClient();
  const today = todayInTz();
  const [{ data: concepts }, { data: assignments }, { data: employees }] = await Promise.all([
    supabase.from("pay_concepts").select("id, code, name, kind, affects_tss, affects_isr, active").eq("company_id", ctx.company.id).order("kind").order("name"),
    supabase
      .from("employee_concepts")
      .select("id, amount, valid_from, valid_to, note, employee:employees(first_name, last_name), concept:pay_concepts(name, kind)")
      .eq("company_id", ctx.company.id)
      .or(`valid_to.is.null,valid_to.gte.${today}`)
      .order("valid_from", { ascending: false }),
    supabase.from("employees").select("id, first_name, last_name").eq("company_id", ctx.company.id).eq("status", "active").order("first_name"),
  ]);
  const list = (concepts ?? []) as Concept[];

  return (
    <div className="grid gap-6 xl:grid-cols-[2fr_3fr]">
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="label-caps">Catálogo de conceptos</h2>
          <NewConceptDialog />
        </div>
        <Card className="rounded-3xl p-0">
          <ul className="divide-y divide-brand-line">
            {list.map((c) => (
              <li key={c.id} className={`flex items-center justify-between gap-2 px-5 py-3 ${c.active ? "" : "opacity-55"}`}>
                <div>
                  <p className="font-semibold">
                    {c.name} <span className="font-mono text-xs text-brand-muted">{c.code}</span>
                  </p>
                  <p className="text-xs text-brand-muted">
                    {c.kind === "income" ? `Ingreso · ${c.affects_tss ? "cotiza TSS" : "no cotiza TSS"} · ${c.affects_isr ? "paga ISR" : "exento de ISR"}` : "Descuento"}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <Chip tone={c.kind === "income" ? "good" : "bad"}>{c.kind === "income" ? "Ingreso" : "Descuento"}</Chip>
                  <ConceptMenu concept={c} />
                </div>
              </li>
            ))}
            {list.length === 0 && <li className="px-5 py-6 text-sm text-brand-muted">Sin conceptos. Crea el primero.</li>}
          </ul>
        </Card>
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="label-caps">Asignados a empleados</h2>
          <AssignConceptDialog
            employees={(employees ?? []).map((e) => ({ id: e.id, name: `${e.first_name} ${e.last_name}` }))}
            concepts={list.filter((c) => c.active).map((c) => ({ id: c.id, name: c.name, kind: c.kind }))}
            today={today}
          />
        </div>
        <Card className="rounded-3xl p-0">
          <ul className="divide-y divide-brand-line">
            {(assignments ?? []).map((a) => {
              const name = a.employee ? `${a.employee.first_name} ${a.employee.last_name}` : "—";
              return (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
                  <div>
                    <p className="font-semibold">
                      {name} · {a.concept?.name}
                    </p>
                    <p className="text-xs text-brand-muted">
                      Desde {formatDate(a.valid_from)}
                      {a.valid_to ? ` hasta ${formatDate(a.valid_to)}` : " · sin fecha de fin"}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <b className={a.concept?.kind === "income" ? "text-status-present" : "text-status-absent"}>
                      {a.concept?.kind === "income" ? "+" : "−"}
                      {formatMoney(Number(a.amount))}
                    </b>
                    <span className="text-xs text-brand-muted">por nómina</span>
                    <DeleteAssignmentButton id={a.id} label={`${a.concept?.name} de ${name}`} />
                  </div>
                </li>
              );
            })}
            {(assignments ?? []).length === 0 && <li className="px-5 py-6 text-sm text-brand-muted">Nadie tiene ingresos o descuentos recurrentes.</li>}
          </ul>
        </Card>
      </section>
    </div>
  );
}
