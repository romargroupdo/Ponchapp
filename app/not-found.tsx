import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { PillTitle } from "@/components/brand/typography";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 p-8 text-center">
      <Logo size="md" />
      <PillTitle pill="no existe.">Esta página</PillTitle>
      <p className="max-w-md text-brand-muted">O no tienes permiso para verla. Si crees que es un error, habla con el administrador.</p>
      <Button asChild size="lg">
        <Link href="/">Ir al inicio</Link>
      </Button>
    </main>
  );
}
