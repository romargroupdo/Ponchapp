"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { NAV, CURRENT_PHASE } from "./nav";
import type { AppRole } from "@/lib/auth/roles";

export function SidebarNav({ role, onNavigate }: { role: AppRole; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav className="flex flex-col gap-1">
      {NAV.filter((i) => i.roles.includes(role)).map((item) => {
        const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
        const soon = item.phase > CURRENT_PHASE;
        const Icon = item.icon;
        const content = (
          <>
            <Icon className="size-5 shrink-0" />
            <span className="flex-1">{item.label}</span>
            {soon && (
              <span className="rounded-md bg-brand-card px-1.5 py-0.5 text-[0.6rem] font-black uppercase tracking-wider text-brand-label">
                Pronto
              </span>
            )}
          </>
        );
        const cls = cn(
          "flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-[0.95rem] font-bold transition-colors",
          active ? "bg-brand-yellow text-brand-navy" : "text-brand-muted hover:bg-brand-card hover:text-foreground",
          soon && "pointer-events-none opacity-50",
        );
        return soon ? (
          <span key={item.href} className={cls} aria-disabled>
            {content}
          </span>
        ) : (
          <Link key={item.href} href={item.href} className={cls} onClick={onNavigate}>
            {content}
          </Link>
        );
      })}
    </nav>
  );
}
