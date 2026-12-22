import type { Metadata } from "next";
import Link from "next/link";
import { BadgeLabel, PillTitle } from "@/components/brand/typography";
import { Card, CardContent } from "@/components/ui/card";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Entrar" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { next, expirada } = await searchParams;
  return (
    <div className="space-y-8">
      <div className="space-y-3 text-center">
        <BadgeLabel badge="PANEL" className="justify-center">
          ACCESO
        </BadgeLabel>
        <PillTitle size="lg" pill="tu equipo.">
          Controla
        </PillTitle>
      </div>
      {expirada !== undefined && (
        <p className="rounded-2xl bg-brand-yellow/15 px-4 py-3 text-center text-sm font-bold text-brand-yellow">
          Tu sesión expiró o fue cerrada. Entra de nuevo.
        </p>
      )}
      <Card className="rounded-3xl border-brand-line">
        <CardContent className="p-6 sm:p-8">
          <LoginForm next={typeof next === "string" ? next : undefined} />
        </CardContent>
      </Card>
      <p className="text-center text-sm text-brand-muted">
        ¿Eres el kiosco de ponche?{" "}
        <Link href="/kiosco" className="font-bold text-brand-yellow hover:underline">
          Abrir modo kiosco
        </Link>
      </p>
    </div>
  );
}
