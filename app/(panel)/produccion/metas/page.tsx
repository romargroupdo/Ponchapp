import { Target } from "lucide-react";
import { requireStaff } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatMoney, todayInTz } from "@/lib/format";
import { Card, CardContent } from "@/components/ui/card";
import { Chip } from "@/components/brand/status";
import { GoalMenu, NewGoalDialog, type Goal } from "./goal-dialogs";

const qty = (n: number) => n.toLocaleString("es-DO", { maximumFractionDigits: 2 });

export default async function GoalsPage() {
  const ctx = await requireStaff();
  const isAdmin = ctx.role === "admin";
  const supabase = await createClient();
  const today = todayInTz();
  const [{ data: goalRows }, { data: items }, { data: departments }, { data: employees }] = await Promise.all([
    supabase
      .from("production_goals")
      .select("id, item_id, employee_id, department_id, daily_target_qty, bonus_type, bonus_value, valid_from, valid_to, active")
      .eq("company_id", ctx.company.id)
      .order("valid_from", { ascending: false }),
    supabase.from("production_items").select("id, name, unit, active").eq("company_id", ctx.company.id).order("name"),
    supabase.from("departments").select("id, name").eq("company_id", ctx.company.id).order("name"),
    supabase.from("employees").select("id, first_name, last_name").eq("company_id", ctx.company.id).eq("status", "active").order("first_name"),
  ]);
  const itemMap = new Map((items ?? []).map((i) => [i.id, i]));
  const deptMap = new Map((departments ?? []).map((d) => [d.id, d.name]));
  const empList = (employees ?? []).map((e) => ({ id: e.id, name: `${e.first_name} ${e.last_name}` }));
  const empMap = new Map(empList.map((e) => [e.id, e.name]));
  const goals: Goal[] = (goalRows ?? []).map((g) => ({ ...g, daily_target_qty: Number(g.daily_target_qty), bonus_value: Number(g.bonus_value) }));
  const lists = { items: (items ?? []).filter((i) => i.active), departments: departments ?? [], employees: empList, today };

  const status = (g: Goal) =>
    !g.active ? <Chip>Pausada</Chip> : g.valid_from > today ? <Chip tone="info">Desde {formatDate(g.valid_from)}</Chip> : g.valid_to && g.valid_to < today ? <Chip>Vencida</Chip> : <Chip tone="good">Vigente</Chip>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-brand-muted">
          Cada día que un empleado alcanza la meta de un producto gana el bono: un monto fijo o un porcentaje de lo que produjo ese día.
        </p>
        {isAdmin && <NewGoalDialog lists={lists} />}
      </div>
      {goals.length === 0 ? (
        <Card className="rounded-3xl">
          <CardContent className="flex flex-col items-center gap-3 p-10 text-center">
            <Target className="size-10 text-brand-label" />
            <p className="font-bold">Sin metas todavía</p>
            <p className="text-sm text-brand-muted">
              {lists.items.length === 0 ? "Primero crea productos en el catálogo." : isAdmin ? "Crea una meta para premiar la productividad." : "Un administrador puede crear metas."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {goals.map((g) => {
            const item = itemMap.get(g.item_id);
            return (
              <Card key={g.id} className={`rounded-3xl ${g.active ? "" : "opacity-60"}`}>
                <CardContent className="space-y-3 p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="label-caps">{g.employee_id ? "Empleado" : g.department_id ? "Departamento" : "Todos"}</p>
                      <p className="font-heading text-lg font-black leading-tight">
                        {g.employee_id ? empMap.get(g.employee_id) ?? "Empleado inactivo" : g.department_id ? deptMap.get(g.department_id) : "Toda la empresa"}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      {status(g)}
                      {isAdmin && <GoalMenu goal={g} lists={lists} />}
                    </div>
                  </div>
                  <p className="text-sm">
                    <b className="text-brand-yellow">
                      {qty(g.daily_target_qty)} {item?.unit ?? ""}
                    </b>{" "}
                    de {item?.name ?? "—"} al día
                  </p>
                  <p className="text-sm text-brand-muted">
                    {isAdmin ? (
                      <>
                        Bono: <b className="text-white">{g.bonus_type === "fixed" ? `${formatMoney(g.bonus_value)} por día` : `${qty(g.bonus_value)} % de lo producido`}</b>
                      </>
                    ) : (
                      "Con bono por día cumplido"
                    )}
                  </p>
                  <p className="text-xs text-brand-muted">
                    {formatDate(g.valid_from)} → {g.valid_to ? formatDate(g.valid_to) : "sin fecha de fin"}
                  </p>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
