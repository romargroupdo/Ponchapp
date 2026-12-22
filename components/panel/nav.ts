import {
  LayoutDashboard,
  Users,
  Fingerprint,
  CalendarClock,
  PackageCheck,
  Wallet,
  BarChart3,
  Settings,
  type LucideIcon,
} from "lucide-react";
import type { AppRole } from "@/lib/auth/roles";

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  roles: AppRole[];
  /** Fase en la que se habilita (las siguientes se muestran como "Pronto") */
  phase: number;
};

export const NAV: NavItem[] = [
  { href: "/", label: "Hoy", icon: LayoutDashboard, roles: ["admin", "supervisor"], phase: 1 },
  { href: "/empleados", label: "Empleados", icon: Users, roles: ["admin", "supervisor"], phase: 1 },
  { href: "/ponches", label: "Ponches", icon: Fingerprint, roles: ["admin", "supervisor"], phase: 2 },
  { href: "/horarios", label: "Horarios y asistencia", icon: CalendarClock, roles: ["admin", "supervisor"], phase: 3 },
  { href: "/produccion", label: "Producción", icon: PackageCheck, roles: ["admin", "supervisor"], phase: 4 },
  { href: "/nomina", label: "Nómina", icon: Wallet, roles: ["admin"], phase: 5 },
  { href: "/reportes", label: "Reportes", icon: BarChart3, roles: ["admin", "supervisor"], phase: 6 },
  { href: "/configuracion", label: "Configuración", icon: Settings, roles: ["admin"], phase: 1 },
];

export const CURRENT_PHASE = 6;
