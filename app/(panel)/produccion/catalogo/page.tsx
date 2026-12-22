import { Package } from "lucide-react";
import { requireStaff } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatMoney } from "@/lib/format";
import { Card, CardContent } from "@/components/ui/card";
import { Chip } from "@/components/brand/status";
import { ItemMenu, NewItemDialog } from "./item-dialogs";

export default async function CatalogPage() {
  const ctx = await requireStaff();
  const isAdmin = ctx.role === "admin";
  const supabase = await createClient();
  const { data } = await supabase
    .from("production_items")
    .select("id, code, name, unit, rate_per_unit, active")
    .eq("company_id", ctx.company.id)
    .order("active", { ascending: false })
    .order("name");
  const items = (data ?? []).map((i) => ({ ...i, rate_per_unit: Number(i.rate_per_unit) }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-brand-muted">
          Productos o tareas que se pagan por unidad. El <b className="text-white">código</b> es el que se escribe en el archivo CSV.
        </p>
        {isAdmin && <NewItemDialog />}
      </div>
      {items.length === 0 ? (
        <Card className="rounded-3xl">
          <CardContent className="flex flex-col items-center gap-3 p-10 text-center">
            <Package className="size-10 text-brand-label" />
            <p className="font-bold">Aún no hay productos</p>
            <p className="text-sm text-brand-muted">{isAdmin ? "Crea el primero para empezar a registrar producción." : "Pide a un administrador que cree el catálogo."}</p>
          </CardContent>
        </Card>
      ) : (
        <Card className="overflow-hidden rounded-3xl p-0">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-brand-line text-left">
                <th className="label-caps px-4 py-3 !text-[0.68rem]">Código</th>
                <th className="label-caps px-2 py-3 !text-[0.68rem]">Producto</th>
                <th className="label-caps px-2 py-3 !text-[0.68rem]">Unidad</th>
                {isAdmin && <th className="label-caps px-2 py-3 text-right !text-[0.68rem]">Tarifa</th>}
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {items.map((i) => (
                <tr key={i.id} className={`border-b border-brand-line/60 last:border-0 ${i.active ? "" : "opacity-55"}`}>
                  <td className="px-4 py-3 font-mono font-bold text-brand-yellow">{i.code}</td>
                  <td className="px-2 py-3 font-semibold">
                    {i.name} {!i.active && <Chip className="ml-2">Inactivo</Chip>}
                  </td>
                  <td className="px-2 py-3 text-brand-muted">{i.unit}</td>
                  {isAdmin && <td className="px-2 py-3 text-right font-bold tabular-nums">{formatMoney(i.rate_per_unit)}</td>}
                  <td className="px-4 py-3 text-right">{isAdmin && <ItemMenu item={i} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
