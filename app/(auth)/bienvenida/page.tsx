import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getAuthContext, SESSION_EXPIRED_URL } from "@/lib/auth/session";
import { BadgeLabel, PillTitle } from "@/components/brand/typography";
import { Card, CardContent } from "@/components/ui/card";
import { OnboardingForm } from "./onboarding-form";

export const metadata: Metadata = { title: "Bienvenida" };

export default async function WelcomePage() {
  const ctx = await getAuthContext();
  if (!ctx) redirect(SESSION_EXPIRED_URL);
  if (ctx.companies.length > 0) redirect("/");
  return (
    <div className="space-y-8">
      <div className="space-y-3 text-center">
        <BadgeLabel badge="PASO 1" className="justify-center">
          TU EMPRESA
        </BadgeLabel>
        <PillTitle size="lg" pill="tu negocio.">
          Registra
        </PillTitle>
        <p className="text-brand-muted">Después podrás agregar más empresas y sucursales.</p>
      </div>
      <Card className="rounded-3xl">
        <CardContent className="p-6 sm:p-8">
          <OnboardingForm />
        </CardContent>
      </Card>
    </div>
  );
}
