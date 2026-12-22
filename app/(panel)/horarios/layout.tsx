import type { Metadata } from "next";
import { requireStaff } from "@/lib/auth/session";
import { PageHeader } from "@/components/brand/typography";
import { SubNav } from "@/components/panel/sub-nav";

export const metadata: Metadata = { title: "Horarios y asistencia" };

const TABS = [
  { href: "/horarios", label: "Asistencia del día" },
  { href: "/horarios/semana", label: "Resumen semanal" },
  { href: "/horarios/turnos", label: "Turnos" },
  { href: "/horarios/permisos", label: "Permisos y vacaciones" },
  { href: "/horarios/feriados", label: "Feriados" },
];

export default async function SchedulesLayout({ children }: LayoutProps<"/horarios">) {
  const ctx = await requireStaff();
  return (
    <>
      <PageHeader badge={ctx.role === "admin" ? "ADMIN" : "SUPERVISOR"} label="HORARIOS Y ASISTENCIA" title="Cuenta" pill="cada hora." />
      <SubNav tabs={TABS} />
      <div className="mt-6">{children}</div>
    </>
  );
}
