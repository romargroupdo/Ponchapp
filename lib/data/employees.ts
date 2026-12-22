import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { AuthContext } from "@/lib/auth/session";

export type EmployeeListFilters = { q?: string; branch?: string; status?: "active" | "inactive" | "all" };

/** Firma URLs temporales (10 min) de fotos privadas. */
export async function signPhotos(paths: (string | null)[]): Promise<Map<string, string>> {
  const clean = [...new Set(paths.filter((p): p is string => !!p))];
  if (clean.length === 0) return new Map();
  const supabase = await createClient();
  const { data } = await supabase.storage.from("employee-photos").createSignedUrls(clean, 600);
  const out = new Map<string, string>();
  for (const d of data ?? []) if (d.path && d.signedUrl) out.set(d.path, d.signedUrl);
  return out;
}

export async function listEmployees(ctx: AuthContext, f: EmployeeListFilters) {
  const supabase = await createClient();
  let q = supabase
    .from("employees")
    .select("id, code, first_name, last_name, cedula, phone, photo_path, status, branch:branches(id, name), department:departments(name), position:positions(name)")
    .eq("company_id", ctx.company.id)
    .order("first_name");
  if (ctx.branchIds) q = q.in("branch_id", ctx.branchIds);
  if (f.branch) q = q.eq("branch_id", f.branch);
  if (f.status !== "all") q = q.eq("status", f.status ?? "active");
  if (f.q) {
    const term = f.q.replace(/[%,()]/g, " ").trim();
    const digits = term.replace(/\D/g, "");
    const ors = [`first_name.ilike.%${term}%`, `last_name.ilike.%${term}%`, `code.ilike.%${term}%`];
    if (digits.length >= 3) ors.push(`cedula.ilike.%${digits}%`);
    q = q.or(ors.join(","));
  }
  const { data, error } = await q;
  if (error) throw error;
  const employees = data ?? [];

  const ids = employees.map((e) => e.id);
  const [{ data: bio }, photos] = await Promise.all([
    ids.length ? supabase.rpc("employee_biometric_status", { p_employee_ids: ids }) : Promise.resolve({ data: [] }),
    signPhotos(employees.map((e) => e.photo_path)),
  ]);
  const bioById = new Map((bio ?? []).map((b) => [b.employee_id, b]));
  return employees.map((e) => ({
    ...e,
    photoUrl: e.photo_path ? (photos.get(e.photo_path) ?? null) : null,
    biometric: bioById.get(e.id) ?? null,
  }));
}

export async function getEmployee(ctx: AuthContext, id: string) {
  const supabase = await createClient();
  const { data: employee } = await supabase
    .from("employees")
    .select("*, branch:branches(id, name), department:departments(id, name), position:positions(id, name)")
    .eq("id", id)
    .eq("company_id", ctx.company.id)
    .maybeSingle();
  if (!employee) return null;

  const [{ data: bio }, { data: compensation }, photos] = await Promise.all([
    supabase.rpc("employee_biometric_status", { p_employee_ids: [id] }),
    ctx.role === "admin"
      ? supabase
          .from("employee_compensation")
          .select("pay_type, hourly_rate, bank_id, bank_account_type, bank_account_last4")
          .eq("employee_id", id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    signPhotos([employee.photo_path]),
  ]);

  return {
    employee,
    photoUrl: employee.photo_path ? (photos.get(employee.photo_path) ?? null) : null,
    biometric: bio?.[0] ?? null,
    compensation,
  };
}

/** Catálogos para formularios: sucursales que el usuario puede gestionar, deptos y puestos activos. */
export async function getEmployeeFormOptions(ctx: AuthContext) {
  const supabase = await createClient();
  let branchQ = supabase.from("branches").select("id, name").eq("company_id", ctx.company.id).eq("active", true).order("name");
  if (ctx.branchIds) branchQ = branchQ.in("id", ctx.branchIds);
  const [{ data: branches }, { data: departments }, { data: positions }, { data: banks }] = await Promise.all([
    branchQ,
    supabase.from("departments").select("id, name").eq("company_id", ctx.company.id).eq("active", true).order("name"),
    supabase.from("positions").select("id, name").eq("company_id", ctx.company.id).eq("active", true).order("name"),
    supabase.from("banks").select("id, name").order("name"),
  ]);
  return { branches: branches ?? [], departments: departments ?? [], positions: positions ?? [], banks: banks ?? [] };
}

export type EmployeeFormOptions = Awaited<ReturnType<typeof getEmployeeFormOptions>>;
