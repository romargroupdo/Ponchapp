"use client";

import { useEffect, useRef } from "react";
import { Delete } from "lucide-react";
import { cn } from "@/lib/utils";

/** Teclado numérico grande para pantallas táctiles. */
export function PinPad({
  value,
  onChange,
  maxLength,
  disabled,
  onEnter,
  enterLabel = "OK",
  enterDisabled,
}: {
  value: string;
  onChange: (v: string) => void;
  maxLength: number;
  disabled?: boolean;
  onEnter?: () => void;
  enterLabel?: string;
  enterDisabled?: boolean;
}) {
  const press = (d: string) => {
    if (disabled || value.length >= maxLength) return;
    onChange(value + d);
  };

  // También acepta el teclado físico (kioscos con laptop o teclado USB)
  const latest = useRef({ value, onChange, maxLength, disabled, onEnter, enterDisabled });
  useEffect(() => {
    latest.current = { value, onChange, maxLength, disabled, onEnter, enterDisabled };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = latest.current;
      if (k.disabled || e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        if (k.value.length < k.maxLength) k.onChange(k.value + e.key);
      } else if (e.key === "Backspace") {
        e.preventDefault();
        k.onChange(k.value.slice(0, -1));
      } else if (e.key === "Enter" && k.onEnter && !k.enterDisabled) {
        e.preventDefault();
        k.onEnter();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const key = "flex h-16 items-center justify-center rounded-2xl bg-brand-card-hover text-2xl font-black transition active:scale-95 disabled:opacity-40 tall:h-[4.5rem] short:h-14";
  return (
    <div className="grid grid-cols-3 gap-3 short:gap-2" role="group" aria-label="Teclado numérico">
      {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
        <button key={d} type="button" className={key} onClick={() => press(d)} disabled={disabled}>
          {d}
        </button>
      ))}
      <button type="button" className={cn(key, "text-brand-muted")} onClick={() => onChange(value.slice(0, -1))} disabled={disabled || !value} aria-label="Borrar">
        <Delete className="size-7" />
      </button>
      <button type="button" className={key} onClick={() => press("0")} disabled={disabled}>
        0
      </button>
      <button
        type="button"
        className={cn(key, "bg-brand-yellow text-lg text-brand-navy")}
        onClick={onEnter}
        disabled={disabled || enterDisabled || !onEnter}
      >
        {enterLabel}
      </button>
    </div>
  );
}

/** Puntos que muestran cuántos dígitos se han escrito (para PINs). */
export function PinDots({ length, max }: { length: number; max: number }) {
  return (
    <div className="flex justify-center gap-3" aria-label={`${length} dígitos`}>
      {Array.from({ length: max }, (_, i) => (
        <span key={i} className={cn("size-4 rounded-full border-2 border-brand-label", i < length && "border-brand-yellow bg-brand-yellow")} />
      ))}
    </div>
  );
}
