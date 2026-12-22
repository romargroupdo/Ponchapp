"use client";

import { useRef, useTransition } from "react";
import { Camera, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { uploadPhoto } from "@/app/(panel)/empleados/actions";

/** Reduce la imagen a 512 px (lado mayor) en WebP antes de subirla. */
async function toWebp(file: File, max = 512): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("No se pudo procesar la imagen"))), "image/webp", 0.85),
  );
}

export function PhotoUploader({ employeeId }: { employeeId: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  return (
    <>
      <input
        ref={input}
        type="file"
        accept="image/*"
        capture="user"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          start(async () => {
            try {
              const blob = await toWebp(file);
              const fd = new FormData();
              fd.set("photo", new File([blob], "photo.webp", { type: "image/webp" }));
              const res = await uploadPhoto(employeeId, fd);
              if (res && !res.ok) toast.error(res.error);
              else toast.success("Foto actualizada");
            } catch (err) {
              toast.error(err instanceof Error ? err.message : "No se pudo subir la foto");
            }
          });
        }}
      />
      <Button variant="secondary" size="sm" disabled={pending} onClick={() => input.current?.click()}>
        {pending ? <Loader2 className="animate-spin" /> : <Camera />} Cambiar foto
      </Button>
    </>
  );
}
