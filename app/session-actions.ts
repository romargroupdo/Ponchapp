"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getAuthContext, ACTIVE_COMPANY_COOKIE } from "@/lib/auth/session";

/** Cambia la empresa activa (solo a una de la que el usuario es miembro). */
export async function setActiveCompany(companyId: string) {
  const ctx = await getAuthContext();
  if (!ctx || !ctx.companies.some((c) => c.id === companyId)) return;
  (await cookies()).set(ACTIVE_COMPANY_COOKIE, companyId, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 365,
  });
  redirect("/");
}
