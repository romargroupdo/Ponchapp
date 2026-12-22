import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { AppRole } from "./roles";

export const ACTIVE_COMPANY_COOKIE = "ponch_company";
/** A dónde mandar cuando hay cookie de sesión pero Auth ya no la reconoce (ver proxy.ts). */
export const SESSION_EXPIRED_URL = "/login?expirada=1";

export type CompanySummary = { id: string; name: string; slug: string };

export type AuthContext = {
  user: { id: string; email: string; fullName: string };
  companies: CompanySummary[];
  company: CompanySummary;
  /** Rol más alto del usuario en la empresa activa */
  role: AppRole;
  /** Sucursales que puede gestionar. `null` = todas (admin). */
  branchIds: string[] | null;
};

const ROLE_RANK: Record<AppRole, number> = { admin: 3, supervisor: 2, employee: 1 };

/** Usuario autenticado (validado contra Auth) o null. */
export const getUser = cache(async () => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  return data.user;
});

/**
 * Contexto de la solicitud: usuario, empresas, empresa activa, rol y sucursales.
 * Memorizado por solicitud con React.cache.
 */
export const getAuthContext = cache(async (): Promise<AuthContext | null> => {
  const user = await getUser();
  if (!user) return null;

  const supabase = await createClient();
  const [{ data: memberships }, { data: profile }] = await Promise.all([
    supabase
      .from("memberships")
      .select("role, branch_id, company:companies(id, name, slug)")
      .eq("user_id", user.id)
      .eq("active", true),
    supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
  ]);

  const rows = (memberships ?? []).filter((m) => m.company);
  if (rows.length === 0) {
    return {
      user: { id: user.id, email: user.email ?? "", fullName: profile?.full_name ?? "" },
      companies: [],
      company: { id: "", name: "", slug: "" },
      role: "employee",
      branchIds: [],
    };
  }

  const companies = Array.from(new Map(rows.map((m) => [m.company!.id, m.company!])).values()).sort((a, b) =>
    a.name.localeCompare(b.name, "es"),
  );

  const cookieStore = await cookies();
  const wanted = cookieStore.get(ACTIVE_COMPANY_COOKIE)?.value;
  const company = companies.find((c) => c.id === wanted) ?? companies[0];

  const inCompany = rows.filter((m) => m.company!.id === company.id);
  const role = inCompany.reduce<AppRole>((best, m) => (ROLE_RANK[m.role] > ROLE_RANK[best] ? m.role : best), "employee");
  const branchIds =
    role === "admin" ? null : inCompany.filter((m) => m.role === "supervisor" && m.branch_id).map((m) => m.branch_id!);

  return {
    user: { id: user.id, email: user.email ?? "", fullName: profile?.full_name ?? "" },
    companies,
    company,
    role,
    branchIds,
  };
});

/** Exige sesión y al menos una empresa. */
export async function requireContext(): Promise<AuthContext> {
  const ctx = await getAuthContext();
  // El proxy solo deja pasar con un JWT válido; si aquí no hay usuario, la sesión fue revocada
  if (!ctx) redirect(SESSION_EXPIRED_URL);
  if (ctx.companies.length === 0) redirect("/bienvenida");
  return ctx;
}

/** Exige admin o supervisor de la empresa activa. Los empleados van a su portal. */
export async function requireStaff(): Promise<AuthContext> {
  const ctx = await requireContext();
  if (ctx.role === "employee") redirect("/portal");
  return ctx;
}

/** Exige admin de la empresa activa. */
export async function requireAdmin(): Promise<AuthContext> {
  const ctx = await requireStaff();
  if (ctx.role !== "admin") redirect("/?error=permiso");
  return ctx;
}
