import { cn } from "@/lib/utils";

/** Ícono de PonchApp: un rostro con un check. Sirve de favicon y de ícono PWA. */
export function LogoMark({ className, title = "PonchApp" }: { className?: string; title?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn("size-9", className)} role="img" aria-label={title}>
      <rect width="64" height="64" rx="16" fill="var(--brand-yellow, #FFD43B)" />
      {/* Rostro */}
      <circle cx="28" cy="30" r="17" fill="none" stroke="var(--brand-navy, #1B2440)" strokeWidth="5" />
      <circle cx="22" cy="27" r="2.6" fill="var(--brand-navy, #1B2440)" />
      <circle cx="34" cy="27" r="2.6" fill="var(--brand-navy, #1B2440)" />
      <path d="M21 35.5c2 2.6 4.3 3.8 7 3.8s5-1.2 7-3.8" fill="none" stroke="var(--brand-navy, #1B2440)" strokeWidth="4" strokeLinecap="round" />
      {/* Check */}
      <circle cx="47" cy="46" r="11" fill="var(--brand-navy, #1B2440)" />
      <path d="M41.5 46.2l3.8 3.8 7.2-7.6" fill="none" stroke="var(--status-present, #4ADE80)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Logo de texto: "Ponch" en blanco y "App" en amarillo. */
export function Logo({ className, size = "md", withMark = true }: { className?: string; size?: "sm" | "md" | "lg" | "xl"; withMark?: boolean }) {
  const text = { sm: "text-xl", md: "text-2xl", lg: "text-4xl", xl: "text-6xl" }[size];
  const mark = { sm: "size-7", md: "size-9", lg: "size-12", xl: "size-16" }[size];
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      {withMark && <LogoMark className={mark} />}
      <span className={cn("font-heading font-black tracking-tight leading-none", text)}>
        <span className="text-foreground">Ponch</span>
        <span className="text-brand-yellow">App</span>
      </span>
    </span>
  );
}
