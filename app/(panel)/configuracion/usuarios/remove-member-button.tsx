"use client";

import { useTransition } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { askConfirm } from "@/components/confirm";
import { Button } from "@/components/ui/button";
import { removeMember } from "../actions";

export function RemoveMemberButton({ id }: { id: string }) {
  const [pending, start] = useTransition();
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Quitar acceso"
      disabled={pending}
      onClick={async () => {
        if (!(await askConfirm("¿Quitar este acceso? La persona ya no podrá entrar a esta empresa con este rol."))) return;
        start(async () => {
          const res = await removeMember(id);
          if (res && !res.ok) toast.error(res.error);
          else toast.success("Acceso retirado");
        });
      }}
    >
      <Trash2 className="text-status-absent" />
    </Button>
  );
}
