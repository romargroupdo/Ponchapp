import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth/session";
import { PageHeader } from "@/components/brand/typography";
import { SubNav } from "@/components/panel/sub-nav";

export const metadata: Metadata = { title: "Configuración" };

const TABS = [
  { href: "/configuracion", label: "Empresa" },
  { href: "/configuracion/sucursales", label: "Sucursales" },
  { href: "/configuracion/kioscos", label: "Kioscos" },
  { href: "/configuracion/reglas", label: "Reglas laborales" },
  { href: "/configuracion/catalogos", label: "Departamentos y puestos" },
  { href: "/configuracion/usuarios", label: "Usuarios y roles" },
  { href: "/configuracion/auditoria", label: "Auditoría" },
];

export default async function ConfigLayout({ children }: LayoutProps<"/configuracion">) {
  await requireAdmin();
  return (
    <>
      <PageHeader badge="ADMIN" label="CONFIGURACIÓN" title="Ajusta" pill="tu empresa." />
      <SubNav tabs={TABS} />
      <div className="mt-6">{children}</div>
    </>
  );
}
