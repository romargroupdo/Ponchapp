import { requireAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CatalogList } from "./catalog-list";

export default async function CatalogsPage() {
  const ctx = await requireAdmin();
  const supabase = await createClient();
  const [{ data: departments }, { data: positions }] = await Promise.all([
    supabase.from("departments").select("id, name, active").eq("company_id", ctx.company.id).order("name"),
    supabase.from("positions").select("id, name, active").eq("company_id", ctx.company.id).order("name"),
  ]);
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card className="rounded-3xl">
        <CardHeader>
          <CardTitle className="font-heading text-xl font-black">Departamentos</CardTitle>
        </CardHeader>
        <CardContent>
          <CatalogList kind="departments" items={departments ?? []} />
        </CardContent>
      </Card>
      <Card className="rounded-3xl">
        <CardHeader>
          <CardTitle className="font-heading text-xl font-black">Puestos</CardTitle>
        </CardHeader>
        <CardContent>
          <CatalogList kind="positions" items={positions ?? []} />
        </CardContent>
      </Card>
    </div>
  );
}
