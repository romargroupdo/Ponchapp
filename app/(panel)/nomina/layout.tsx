import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth/session";
import { PageHeader } from "@/components/brand/typography";
import { SubNav } from "@/components/panel/sub-nav";

export const metadata: Metadata = { title: "Nómina" };

const TABS = [
  { href: "/nomina", label: "Nóminas" },
  { href: "/nomina/prestamos", label: "Préstamos y avances" },
  { href: "/nomina/conceptos", label: "Ingresos y descuentos" },
];

export default async function PayrollLayout({ children }: LayoutProps<"/nomina">) {
  await requireAdmin();
  return (
    <>
      <PageHeader badge="ADMIN" label="NÓMINA" title="Paga justo," pill="a tiempo." />
      <SubNav tabs={TABS} />
      <div className="mt-6">{children}</div>
    </>
  );
}
