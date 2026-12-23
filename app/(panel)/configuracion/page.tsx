import { requireAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CompanyForm } from "./company-form";

export default async function CompanySettingsPage() {
  const ctx = await requireAdmin();
  const supabase = await createClient();
  const { data: company } = await supabase
    .from("companies")
    .select("name, rnc, pay_frequency, face_match_threshold, require_blink, punch_lunch, timezone, currency")
    .eq("id", ctx.company.id)
    .single();
  if (!company) return null;
  return (
    <Card className="max-w-2xl rounded-3xl">
      <CardHeader>
        <CardTitle className="font-heading text-xl font-black">Datos de la empresa</CardTitle>
      </CardHeader>
      <CardContent>
        <CompanyForm company={company} />
      </CardContent>
    </Card>
  );
}
