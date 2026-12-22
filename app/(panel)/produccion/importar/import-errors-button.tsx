"use client";

import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { csvCell } from "@/lib/production/csv";

export function ImportErrorsButton({ fileName, errors }: { fileName: string; errors: { row: number; errors: string[] }[] }) {
  const onClick = () => {
    const csv = ["fila,errores", ...errors.map((e) => [e.row, e.errors.join(" | ")].map(csvCell).join(","))].join("\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `errores-${fileName.replace(/\.\w+$/, "")}.csv` });
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <Button variant="ghost" size="sm" onClick={onClick}>
      <Download /> Errores
    </Button>
  );
}
