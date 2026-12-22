import { requireAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { ROLE_LABELS } from "@/lib/auth/roles";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Chip } from "@/components/brand/status";
import { MemberDialog } from "./member-dialog";
import { RemoveMemberButton } from "./remove-member-button";

export default async function UsersPage() {
  const ctx = await requireAdmin();
  const supabase = await createClient();
  const [{ data: memberships }, { data: branches }, { data: employees }] = await Promise.all([
    supabase
      .from("memberships")
      .select("id, user_id, role, branch:branches(name), created_at")
      .eq("company_id", ctx.company.id)
      .order("created_at"),
    supabase.from("branches").select("id, name").eq("company_id", ctx.company.id).eq("active", true).order("name"),
    supabase
      .from("employees")
      .select("id, first_name, last_name, code")
      .eq("company_id", ctx.company.id)
      .eq("status", "active")
      .is("user_id", null)
      .order("first_name"),
  ]);
  const userIds = [...new Set((memberships ?? []).map((m) => m.user_id))];
  const { data: profiles } = userIds.length
    ? await supabase.from("profiles").select("id, full_name, email").in("id", userIds)
    : { data: [] };
  const byId = new Map((profiles ?? []).map((p) => [p.id, p]));

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-brand-muted">
          Los <b>supervisores</b> solo ven y gestionan su sucursal y no ven tarifas ni nómina. Los <b>empleados</b> solo ven su portal.
        </p>
        <MemberDialog branches={branches ?? []} employees={employees ?? []} />
      </div>
      <Card className="rounded-3xl">
        <CardContent className="p-2 sm:p-4">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Persona</TableHead>
                <TableHead>Rol</TableHead>
                <TableHead>Sucursal</TableHead>
                <TableHead className="w-12" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {(memberships ?? []).map((m) => {
                const p = byId.get(m.user_id);
                return (
                  <TableRow key={m.id}>
                    <TableCell>
                      <p className="font-bold">{p?.full_name || "—"}</p>
                      <p className="text-xs text-brand-muted">{p?.email}</p>
                    </TableCell>
                    <TableCell>
                      <Chip tone={m.role === "admin" ? "warn" : m.role === "supervisor" ? "info" : "neutral"}>{ROLE_LABELS[m.role]}</Chip>
                    </TableCell>
                    <TableCell className="text-brand-muted">{m.branch?.name ?? (m.role === "admin" ? "Todas" : "—")}</TableCell>
                    <TableCell>{m.user_id !== ctx.user.id && <RemoveMemberButton id={m.id} />}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
