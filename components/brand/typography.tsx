import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Título grande y pesado con la frase clave en una píldora amarilla.
 * <PillTitle pill="en un segundo.">Ponchar</PillTitle>
 */
export function PillTitle({
  children,
  pill,
  as: Tag = "h1",
  size = "lg",
  className,
}: {
  children?: ReactNode;
  pill?: ReactNode;
  as?: "h1" | "h2" | "h3";
  size?: "md" | "lg" | "xl" | "kiosk";
  className?: string;
}) {
  const sizes = {
    md: "text-2xl sm:text-3xl",
    lg: "text-3xl sm:text-4xl",
    xl: "text-4xl sm:text-6xl",
    kiosk: "text-5xl sm:text-7xl",
  } as const;
  return (
    <Tag className={cn("title-heavy", sizes[size], className)}>
      {children}
      {children && pill ? " " : null}
      {pill && <span className="title-pill">{pill}</span>}
    </Tag>
  );
}

/** Badge amarillo + label periwinkle, p. ej. [KIOSCO] PONCHE */
export function BadgeLabel({ badge, children, className }: { badge: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div className={cn("inline-flex items-center gap-2", className)}>
      <span className="rounded-md bg-brand-yellow px-2 py-0.5 text-[0.7rem] font-black uppercase tracking-[0.14em] text-brand-navy">
        {badge}
      </span>
      {children && <span className="label-caps">{children}</span>}
    </div>
  );
}

/** Encabezado estándar de página del panel. */
export function PageHeader({
  badge,
  label,
  title,
  pill,
  description,
  actions,
}: {
  badge?: ReactNode;
  label?: ReactNode;
  title?: ReactNode;
  pill?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="space-y-3">
        {badge && <BadgeLabel badge={badge}>{label}</BadgeLabel>}
        <PillTitle pill={pill}>{title}</PillTitle>
        {description && <p className="max-w-2xl text-brand-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
