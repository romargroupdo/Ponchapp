"use client";

import { useRef, useState, useTransition } from "react";
import { AlertTriangle, CheckCircle2, Download, FileUp, Loader2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { CSV_MAX_BYTES, CSV_TEMPLATE, csvCell, type CsvRowError } from "@/lib/production/csv";
import { formatDate } from "@/lib/format";
import { commitImport, previewImport, type ImportPreview } from "../actions";

function download(name: string, content: string) {
  // BOM para que Excel abra los acentos bien
  const url = URL.createObjectURL(new Blob(["\uFEFF" + content], { type: "text/csv;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  URL.revokeObjectURL(url);
}

/** UTF-8; si trae caracteres inválidos (Excel en Windows guarda en ANSI), se relee como Windows-1252. */
async function readText(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const utf8 = new TextDecoder("utf-8").decode(buf);
  return utf8.includes("\uFFFD") ? new TextDecoder("windows-1252").decode(buf) : utf8;
}

export function errorReport(errors: CsvRowError[]) {
  const lines = ["fila,errores,contenido_original", ...errors.map((e) => [e.row, e.errors.join(" | "), e.raw.join(" · ")].map(csvCell).join(","))];
  return lines.join("\n");
}

const qty = (n: number) => n.toLocaleString("es-DO", { maximumFractionDigits: 2 });

export function Importer() {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [committing, startCommit] = useTransition();

  const reset = () => {
    setFile(null);
    setPreview(null);
    setDone(null);
    if (input.current) input.current.value = "";
  };

  const onFile = (f: File | undefined) => {
    if (!f) return;
    setDone(null);
    if (f.size > CSV_MAX_BYTES) {
      toast.error("El archivo pasa de 2 MB.");
      return;
    }
    if (!/\.(csv|txt)$/i.test(f.name)) {
      toast.error("Sube un archivo .csv (en Excel: Guardar como → CSV).");
      return;
    }
    start(async () => {
      const text = await readText(f);
      setFile({ name: f.name, text });
      setPreview(await previewImport(text));
    });
  };

  const commit = () =>
    file &&
    startCommit(async () => {
      const r = await commitImport(file.text, file.name);
      if (r?.ok) {
        toast.success(r.message ?? "Importado");
        setDone(r.message ?? "Importado");
        setFile((f) => f && { ...f, text: "" });
      } else if (r && !r.ok) toast.error(r.error);
    });

  return (
    <div className="space-y-4">
      <Card className="rounded-3xl">
        <CardContent className="flex flex-col gap-4 p-6 md:flex-row md:items-center md:justify-between">
          <div className="space-y-1">
            <p className="font-heading text-lg font-black">Sube la producción en un archivo CSV</p>
            <p className="text-sm text-brand-muted">
              Columnas: <b className="text-white">fecha, empleado, producto, cantidad</b> y <b className="text-white">nota</b> (opcional). El empleado puede ser su código o su cédula;
              el producto, su código del catálogo. Coma o punto y coma como separador.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <Button variant="outline" onClick={() => download("plantilla-produccion.csv", CSV_TEMPLATE)}>
              <Download /> Plantilla
            </Button>
            <Button onClick={() => input.current?.click()} disabled={pending || committing}>
              {pending ? <Loader2 className="animate-spin" /> : <FileUp />} Elegir archivo
            </Button>
            <input ref={input} type="file" accept=".csv,.txt,text/csv" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} aria-label="Archivo CSV" />
          </div>
        </CardContent>
      </Card>

      {preview && file && (
        <Card className="rounded-3xl">
          <CardContent className="space-y-4 p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="label-caps">Archivo</p>
                <p className="font-bold">{file.name}</p>
              </div>
              <Button variant="ghost" size="sm" onClick={reset}>
                <X /> {done ? "Importar otro" : "Cancelar"}
              </Button>
            </div>

            {preview.fileError ? (
              <p className="flex items-start gap-2 rounded-2xl bg-status-absent/10 p-4 text-sm text-status-absent">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" /> {preview.fileError}
              </p>
            ) : (
              <>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-2xl bg-brand-navy/50 p-4">
                    <p className="label-caps">Filas</p>
                    <p className="font-heading text-3xl font-black">{preview.total}</p>
                  </div>
                  <div className="rounded-2xl bg-status-present/10 p-4">
                    <p className="label-caps !text-status-present">Listas para importar</p>
                    <p className="font-heading text-3xl font-black text-status-present">{preview.validCount}</p>
                    {preview.validCount > 0 && <p className="text-xs text-brand-muted">{qty(preview.totalQuantity)} unidades en total</p>}
                  </div>
                  <div className={`rounded-2xl p-4 ${preview.errors.length ? "bg-status-absent/10" : "bg-brand-navy/50"}`}>
                    <p className={`label-caps ${preview.errors.length ? "!text-status-absent" : ""}`}>Con errores</p>
                    <p className={`font-heading text-3xl font-black ${preview.errors.length ? "text-status-absent" : ""}`}>{preview.total - preview.validCount}</p>
                  </div>
                </div>

                {done ? (
                  <p className="flex items-center gap-2 rounded-2xl bg-status-present/10 p-4 font-semibold text-status-present">
                    <CheckCircle2 className="size-5" /> {done}
                  </p>
                ) : (
                  <div className="flex flex-wrap items-center gap-3">
                    <Button size="lg" onClick={commit} disabled={committing || preview.validCount === 0}>
                      {committing ? <Loader2 className="animate-spin" /> : <Upload />}
                      Importar {preview.validCount} fila{preview.validCount === 1 ? "" : "s"}
                    </Button>
                    {preview.errors.length > 0 && preview.validCount > 0 && (
                      <p className="text-sm text-brand-muted">Las filas con errores no se importan. Corrígelas y súbelas en otro archivo.</p>
                    )}
                  </div>
                )}

                {preview.errors.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-bold text-status-absent">Errores por fila</p>
                      <Button variant="outline" size="sm" onClick={() => download(`errores-${file.name.replace(/\.\w+$/, "")}.csv`, errorReport(preview.errors))}>
                        <Download /> Descargar reporte
                      </Button>
                    </div>
                    <div className="max-h-96 overflow-y-auto rounded-2xl border border-brand-line">
                      <table className="w-full text-sm">
                        <thead className="sticky top-0 bg-brand-card">
                          <tr className="border-b border-brand-line text-left">
                            <th className="label-caps w-16 px-3 py-2 !text-[0.65rem]">Fila</th>
                            <th className="label-caps px-3 py-2 !text-[0.65rem]">Problema</th>
                          </tr>
                        </thead>
                        <tbody>
                          {preview.errors.map((e) => (
                            <tr key={e.row} className="border-b border-brand-line/60 align-top last:border-0">
                              <td className="px-3 py-2 font-mono font-bold">{e.row}</td>
                              <td className="px-3 py-2">
                                <ul className="space-y-0.5">
                                  {e.errors.map((m) => (
                                    <li key={m}>{m}</li>
                                  ))}
                                </ul>
                                <p className="mt-1 truncate font-mono text-xs text-brand-muted">{e.raw.join(" · ")}</p>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {preview.sample.length > 0 && !done && (
                  <details className="rounded-2xl border border-brand-line p-3">
                    <summary className="cursor-pointer text-sm font-bold">
                      Ver filas válidas {preview.validCount > preview.sample.length && `(primeras ${preview.sample.length})`}
                    </summary>
                    <table className="mt-2 w-full text-sm">
                      <tbody>
                        {preview.sample.map((r) => (
                          <tr key={r.row} className="border-b border-brand-line/60 last:border-0">
                            <td className="py-1.5 pr-2 font-mono text-brand-muted">{r.row}</td>
                            <td className="py-1.5 pr-2">{formatDate(r.workDate)}</td>
                            <td className="py-1.5 pr-2 font-semibold">{r.employeeName}</td>
                            <td className="py-1.5 pr-2">{r.itemName}</td>
                            <td className="py-1.5 text-right font-bold tabular-nums">{qty(r.quantity)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </details>
                )}
              </>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
