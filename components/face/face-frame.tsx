import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Vista de cámara en espejo con un óvalo guía. `tone` colorea el óvalo según el estado.
 */
export function FaceFrame({
  videoRef,
  tone = "idle",
  children,
  className,
}: {
  videoRef: React.Ref<HTMLVideoElement>;
  tone?: "idle" | "ok" | "warn" | "bad";
  children?: ReactNode;
  className?: string;
}) {
  const stroke = { idle: "var(--brand-label)", ok: "var(--status-present)", warn: "var(--brand-yellow)", bad: "var(--status-absent)" }[tone];
  return (
    <div className={cn("relative aspect-[4/3] w-full overflow-hidden rounded-3xl bg-black [container-type:size]", className)}>
      <video ref={videoRef} playsInline muted className="absolute inset-0 size-full -scale-x-100 object-cover" />
      {/* Óvalo guía: siempre entero y centrado, sea el cuadro ancho o alto */}
      <div
        className={cn(
          "pointer-events-none absolute inset-0 m-auto aspect-[164/216] h-[min(70cqh,112cqw)] translate-y-[3cqh] rounded-[50%] border-4 shadow-[0_0_0_200vmax_rgb(27_36_64/0.55)] transition-[border-color] duration-200",
          tone === "idle" && "border-dashed",
        )}
        style={{ borderColor: stroke }}
      />
      {children}
    </div>
  );
}
