import { MapPin, Phone } from "lucide-react";
import { requireAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent } from "@/components/ui/card";
import { Chip } from "@/components/brand/status";
import { BranchDialog } from "./branch-dialog";

export default async function BranchesPage() {
  const ctx = await requireAdmin();
  const supabase = await createClient();
  const { data: branches } = await supabase
    .from("branches")
    .select("id, name, address, phone, active")
    .eq("company_id", ctx.company.id)
    .order("name");

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <BranchDialog />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {(branches ?? []).map((b) => (
          <Card key={b.id} className="rounded-3xl">
            <CardContent className="space-y-3 p-6">
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-heading text-lg font-black">{b.name}</h3>
                <Chip tone={b.active ? "good" : "neutral"}>{b.active ? "Activa" : "Inactiva"}</Chip>
              </div>
              {b.address && (
                <p className="flex items-center gap-2 text-sm text-brand-muted">
                  <MapPin className="size-4" /> {b.address}
                </p>
              )}
              {b.phone && (
                <p className="flex items-center gap-2 text-sm text-brand-muted">
                  <Phone className="size-4" /> {b.phone}
                </p>
              )}
              <BranchDialog branch={b} />
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
