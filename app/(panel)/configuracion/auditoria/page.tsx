import { requireAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Chip } from "@/components/brand/status";
import { formatInTz } from "@/lib/format";

const TABLES: Record<string, string> = {
  companies: "Empresa",
  memberships: "Acceso",
  employees: "Empleado",
  employee_compensation: "Tarifa / banco",
  employee_credentials: "PIN de kiosco",
  face_embeddings: "Rostro",
  biometric_consents: "Consentimiento",
};
const ACTIONS = { insert: "Creó", update: "Modificó", delete: "Eliminó" } as const;

export default async function AuditPage() {
  const ctx = await requireAdmin();
  const supabase = await createClient();
  const { data: rows } = await supabase
    .from("audit_log")
    .select("id, table_name, record_id, action, changed_fields, reason, actor_id, actor_kind, created_at")
    .eq("company_id", ctx.company.id)
    .order("created_at", { ascending: false })
    .limit(200);
  const actorIds = [...new Set((rows ?? []).map((r) => r.actor_id).filter(Boolean))] as string[];
  const { data: actors } = actorIds.length
    ? await supabase.from("profiles").select("id, full_name").in("id", actorIds)
    : { data: [] };
  const names = new Map((actors ?? []).map((a) => [a.id, a.full_name]));

  return (
    <Card className="rounded-3xl">
      <CardContent className="p-2 sm:p-4">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Fecha</TableHead>
              <TableHead>Quién</TableHead>
              <TableHead>Acción</TableHead>
              <TableHead>Campos</TableHead>
              <TableHead>Motivo</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(rows ?? []).map((r) => (
              <TableRow key={r.id}>
                <TableCell className="whitespace-nowrap text-sm">{formatInTz(r.created_at, "d MMM yyyy h:mm a")}</TableCell>
                <TableCell className="text-sm">
                  {r.actor_kind === "user" ? (names.get(r.actor_id ?? "") ?? "Usuario") : r.actor_kind === "kiosk" ? "Kiosco" : "Sistema"}
                </TableCell>
                <TableCell>
                  <Chip tone={r.action === "delete" ? "bad" : r.action === "insert" ? "good" : "info"}>
                    {ACTIONS[r.action as keyof typeof ACTIONS]} {TABLES[r.table_name] ?? r.table_name}
                  </Chip>
                </TableCell>
                <TableCell className="max-w-56 truncate text-xs text-brand-muted">{r.changed_fields?.join(", ") ?? "—"}</TableCell>
                <TableCell className="text-sm">{r.reason ?? "—"}</TableCell>
              </TableRow>
            ))}
            {(rows ?? []).length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="py-8 text-center text-brand-muted">
                  Sin movimientos todavía.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
