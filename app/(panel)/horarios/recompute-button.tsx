"use client";

import { useTransition } from "react";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { recomputeRange } from "./actions";

export function RecomputeButton({ from, to }: { from: string; to: string }) {
  const [pending, start] = useTransition();
  return (
    <Button
      variant="outline"
      className="h-10"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await recomputeRange(from, to);
          if (r?.ok) toast.success(r.message ?? "Listo");
          else if (r) toast.error(r.error);
        })
      }
    >
      <RefreshCw className={pending ? "animate-spin" : ""} /> Recalcular
    </Button>
  );
}
