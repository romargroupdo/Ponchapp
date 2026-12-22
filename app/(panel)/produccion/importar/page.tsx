import { requireStaff } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatInTz } from "@/lib/format";
import { Card } from "@/components/ui/card";
import { Chip } from "@/components/brand/status";
import { Importer } from "./importer";
import { ImportErrorsButton } from "./import-errors-button";

export default async function ImportPage() {
  const ctx = await requireStaff();
  const supabase = await createClient();
  // RLS: el admin ve todas; el supervisor solo las suyas
  const { data: imports } = await supabase
    .from("production_imports")
    .select("id, file_name, total_rows, ok_rows, error_rows, errors, created_at")
    .eq("company_id", ctx.company.id)
    .order("created_at", { ascending: false })
    .limit(10);

  return (
    <div className="space-y-6">
      <Importer />
      {(imports ?? []).length > 0 && (
        <section className="space-y-2">
          <h2 className="label-caps">Importaciones recientes</h2>
          <Card className="overflow-x-auto rounded-3xl p-0">
            <table className="w-full min-w-[520px] text-sm">
              <tbody>
                {imports!.map((i) => (
                  <tr key={i.id} className="border-b border-brand-line/60 last:border-0">
                    <td className="px-4 py-3">
                      <p className="font-semibold">{i.file_name}</p>
                      <p className="text-xs text-brand-muted">{formatInTz(i.created_at, "d MMM yyyy, h:mm a")}</p>
                    </td>
                    <td className="px-2 py-3 text-right">
                      <Chip tone="good">{i.ok_rows} importadas</Chip>
                    </td>
                    <td className="px-2 py-3 text-right">{i.error_rows > 0 ? <Chip tone="bad">{i.error_rows} con errores</Chip> : <Chip>Sin errores</Chip>}</td>
                    <td className="px-4 py-3 text-right">
                      {i.error_rows > 0 && <ImportErrorsButton fileName={i.file_name} errors={i.errors as { row: number; errors: string[] }[]} />}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </section>
      )}
    </div>
  );
}
