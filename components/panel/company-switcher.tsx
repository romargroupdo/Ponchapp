"use client";

import { useTransition } from "react";
import { Building2, Check, ChevronsUpDown } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { setActiveCompany } from "@/app/session-actions";
import type { CompanySummary } from "@/lib/auth/session";

export function CompanySwitcher({ companies, active }: { companies: CompanySummary[]; active: CompanySummary }) {
  const [pending, start] = useTransition();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="flex w-full items-center gap-3 rounded-2xl bg-brand-card px-3 py-2.5 text-left outline-none hover:bg-brand-card-hover focus-visible:ring-3 focus-visible:ring-ring/40 disabled:opacity-60"
        disabled={pending}
      >
        <Building2 className="size-5 text-brand-yellow" />
        <span className="min-w-0 flex-1">
          <span className="label-caps block !text-[0.6rem]">Empresa</span>
          <span className="block truncate text-sm font-extrabold">{active.name}</span>
        </span>
        {companies.length > 1 && <ChevronsUpDown className="size-4 text-brand-muted" />}
      </DropdownMenuTrigger>
      {companies.length > 1 && (
        <DropdownMenuContent align="start" className="w-64">
          <DropdownMenuLabel>Cambiar de empresa</DropdownMenuLabel>
          <DropdownMenuSeparator />
          {companies.map((c) => (
            <DropdownMenuItem key={c.id} onSelect={() => start(() => setActiveCompany(c.id))}>
              <span className="flex-1 truncate">{c.name}</span>
              {c.id === active.id && <Check className="size-4" />}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      )}
    </DropdownMenu>
  );
}
