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
    <div className={cn("relative aspect-[4/3] w-full overflow-hidden rounded-3xl bg-black", className)}>
      <video ref={videoRef} playsInline muted className="absolute inset-0 size-full -scale-x-100 object-cover" />
      <svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" className="pointer-events-none absolute inset-0 size-full">
        <defs>
          <mask id="face-hole">
            <rect width="400" height="300" fill="white" />
            <ellipse cx="200" cy="150" rx="82" ry="108" fill="black" />
          </mask>
        </defs>
        <rect width="400" height="300" fill="rgba(27,36,64,0.55)" mask="url(#face-hole)" />
        <ellipse
          cx="200"
          cy="150"
          rx="82"
          ry="108"
          fill="none"
          stroke={stroke}
          strokeWidth="4"
          strokeDasharray={tone === "idle" ? "10 8" : undefined}
          className="transition-[stroke] duration-200"
        />
      </svg>
      {children}
    </div>
  );
}
