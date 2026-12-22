import type { Metadata } from "next";
import { requireStaff } from "@/lib/auth/session";
import { PageHeader } from "@/components/brand/typography";
import { SubNav } from "@/components/panel/sub-nav";

export const metadata: Metadata = { title: "Producción" };

const TABS = [
  { href: "/produccion", label: "Tablero" },
  { href: "/produccion/registro", label: "Registro" },
  { href: "/produccion/importar", label: "Importar CSV" },
  { href: "/produccion/metas", label: "Metas y bonos" },
  { href: "/produccion/catalogo", label: "Catálogo" },
];

export default async function ProductionLayout({ children }: LayoutProps<"/produccion">) {
  const ctx = await requireStaff();
  return (
    <>
      <PageHeader badge={ctx.role === "admin" ? "ADMIN" : "SUPERVISOR"} label="PRODUCCIÓN" title="Cada pieza" pill="cuenta." />
      <SubNav tabs={TABS} />
      <div className="mt-6">{children}</div>
    </>
  );
}
