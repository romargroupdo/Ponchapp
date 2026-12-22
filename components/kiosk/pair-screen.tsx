"use client";

import { useState } from "react";
import { Loader2, MonitorSmartphone } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { BadgeLabel, PillTitle } from "@/components/brand/typography";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Primera vez en este navegador: vincularlo como kiosco con el código y el PIN creados en el panel. */
export function PairScreen() {
  const [code, setCode] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPending(true);
    setError("");
    try {
      const res = await fetch("/api/kiosk/pair", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: code.replace(/[\s-]/g, ""), pin }),
      });
      if (res.ok) {
        window.location.reload();
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      setError(data.error ?? "No se pudo vincular");
    } catch {
      setError("Sin conexión con el servidor");
    }
    setPending(false);
  };

  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <div className="w-full max-w-lg space-y-8">
        <div className="space-y-5 text-center">
          <div className="flex justify-center">
            <Logo size="lg" />
          </div>
          <div className="flex justify-center">
            <BadgeLabel badge="KIOSCO">VINCULAR DISPOSITIVO</BadgeLabel>
          </div>
          <PillTitle size="lg" pill="este equipo." className="text-center">
            Activa
          </PillTitle>
          <p className="text-brand-muted">
            Un administrador crea el kiosco en <b className="text-white">Configuración → Kioscos</b> y te da un código de 8 caracteres y un PIN.
          </p>
        </div>
        <Card className="rounded-3xl">
          <CardContent className="p-6 sm:p-8">
            <form onSubmit={submit} className="space-y-5">
              <div className="space-y-2">
                <Label htmlFor="code" className="label-caps">
                  Código del kiosco
                </Label>
                <Input
                  id="code"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  maxLength={9}
                  autoComplete="off"
                  autoCapitalize="characters"
                  placeholder="ABCD2345"
                  className="h-16 text-center text-2xl font-black tracking-[0.3em]"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="pin" className="label-caps">
                  PIN del dispositivo
                </Label>
                <Input
                  id="pin"
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
                  type="password"
                  inputMode="numeric"
                  maxLength={8}
                  autoComplete="off"
                  className="h-16 text-center text-2xl font-black tracking-[0.3em]"
                />
              </div>
              {error && <p className="text-center text-sm font-bold text-status-absent">{error}</p>}
              <Button type="submit" size="xl" className="w-full" disabled={pending || code.length < 8 || pin.length < 4}>
                {pending ? <Loader2 className="animate-spin" /> : <MonitorSmartphone />} Vincular kiosco
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
