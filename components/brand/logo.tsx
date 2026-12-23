import { cn } from "@/lib/utils";
import { LOGO_CHECK, LOGO_FRAME, LOGO_VIEWBOX } from "@/lib/brand";

/** Ícono de PonchApp: marco de reconocimiento facial con un check (persona verificada). */
export function LogoMark({ className, title = "PonchApp" }: { className?: string; title?: string }) {
  return (
    <svg viewBox={LOGO_VIEWBOX} className={cn("size-9 shrink-0", className)} fill="none" role="img" aria-label={title}>
      <path d={LOGO_FRAME} stroke="var(--brand-text, #FFFFFF)" strokeWidth="6" />
      <path d={LOGO_CHECK} stroke="var(--brand-yellow, #FFD43B)" strokeWidth="7.5" />
    </svg>
  );
}

/** Logo completo: ícono + "PonchApp" en Manrope, con "App" más ligero. */
export function Logo({ className, size = "md", withMark = true }: { className?: string; size?: "sm" | "md" | "lg" | "xl"; withMark?: boolean }) {
  const text = { sm: "text-xl", md: "text-2xl", lg: "text-4xl", xl: "text-6xl" }[size];
  const mark = { sm: "size-6", md: "size-8", lg: "size-11", xl: "size-16" }[size];
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      {withMark && <LogoMark className={mark} />}
      <span className={cn("font-logo font-extrabold leading-none tracking-[-0.03em] text-foreground", text)}>
        Ponch<span className="font-medium">App</span>
      </span>
    </span>
  );
}
