import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight, KeyRound, ScanFace, UserCog, WifiOff } from "lucide-react";
import { addDays, format, parseISO } from "date-fns";
import { requireStaff } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { signPhotos } from "@/lib/data/employees";
import { PageHeader } from "@/components/brand/typography";
import { Chip } from "@/components/brand/status";
import { EmployeeAvatar } from "@/components/employees/employee-avatar";
import { NativeSelect } from "@/components/forms";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { dayRangeUtc, formatDate, formatInTz, isoToLocalInput, todayInTz } from "@/lib/format";
import { PUNCH_SOURCE_LABEL, PUNCH_TYPE_LABEL, PUNCH_TYPE_TONE, type PunchType } from "@/lib/kiosk/labels";
import { cn } from "@/lib/utils";
import { AddPunchDialog, PunchActions } from "./punch-dialogs";

export const metadata: Metadata = { title: "Ponches" };

const SOURCE_ICON = { face: ScanFace, manual_pin: KeyRound, supervisor: UserCog, offline_sync: WifiOff } as const;
const MAX_ROWS = 500;

export default async function PunchesPage({ searchParams }: PageProps<"/ponches">) {
  const ctx = await requireStaff();
  const sp = await searchParams;
  const str = (v: string | string[] | undefined) => (typeof v === "string" && v ? v : undefined);
  const today = todayInTz();
  const day = /^\d{4}-\d{2}-\d{2}$/.test(str(sp.fecha) ?? "") ? str(sp.fecha)! : today;
  const branch = str(sp.sucursal);
  const onlyReview = str(sp.revisar) === "1";
  const q = str(sp.q)?.toLowerCase();

  const supabase = await createClient();
  let query = supabase
    .from("punches")
    .select(
      "id, type, punched_at, source, similarity, liveness_method, needs_review, review_note, voided, void_reason, evidence_path, branch:branches(name), employee:employees!inner(id, first_name, last_name, code, photo_path)",
    )
    .eq("company_id", ctx.company.id)
    .order("punched_at", { ascending: false })
    .limit(MAX_ROWS);
  if (onlyReview) {
    // Pendientes de revisión de cualquier fecha
    query = query.eq("needs_review", true).eq("voided", false);
  } else {
    const { from, to } = dayRangeUtc(day);
    query = query.gte("punched_at", from).lt("punched_at", to);
  }
  if (branch) query = query.eq("branch_id", branch);
  if (ctx.branchIds) query = query.in("branch_id", ctx.branchIds);

  let employeesQuery = supabase
    .from("employees")
    .select("id, first_name, last_name, code")
    .eq("company_id", ctx.company.id)
    .eq("status", "active")
    .order("first_name");
  if (ctx.branchIds) employeesQuery = employeesQuery.in("branch_id", ctx.branchIds);
  let branchesQuery = supabase.from("branches").select("id, name").eq("company_id", ctx.company.id).order("name");
  if (ctx.branchIds) branchesQuery = branchesQuery.in("id", ctx.branchIds);

  let reviewCountQuery = supabase
    .from("punches")
    .select("id", { count: "exact", head: true })
    .eq("company_id", ctx.company.id)
    .eq("needs_review", true)
    .eq("voided", false);
  if (ctx.branchIds) reviewCountQuery = reviewCountQuery.in("branch_id", ctx.branchIds);

  const [{ data: rawPunches }, { data: employees }, { data: branches }, { count: reviewCount }, { data: company }] = await Promise.all([
    query,
    employeesQuery,
    branchesQuery,
    reviewCountQuery,
    supabase.from("companies").select("punch_lunch").eq("id", ctx.company.id).single(),
  ]);
  const punchLunch = company?.punch_lunch ?? true;

  const punches = (rawPunches ?? []).filter((p) => {
    if (!q) return true;
    const e = p.employee;
    return `${e.first_name} ${e.last_name} ${e.code}`.toLowerCase().includes(q);
  });

  const [photos, evidence] = await Promise.all([
    signPhotos(punches.map((p) => p.employee.photo_path)),
    (async () => {
      const paths = punches.map((p) => p.evidence_path).filter((x): x is string => !!x);
      if (!paths.length) return new Map<string, string>();
      const { data } = await supabase.storage.from("punch-evidence").createSignedUrls(paths, 600);
      const m = new Map<string, string>();
      for (const d of data ?? []) if (d.path && d.signedUrl) m.set(d.path, d.signedUrl);
      return m;
    })(),
  ]);

  const shift = (n: number) => format(addDays(parseISO(day), n), "yyyy-MM-dd");
  const linkFor = (params: Record<string, string | undefined>) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries({ fecha: day, sucursal: branch, q: str(sp.q), ...params })) if (v) u.set(k, v);
    return `/ponches?${u.toString()}`;
  };
  const counts = punches.reduce(
    (acc, p) => {
      if (!p.voided) acc[p.type as PunchType] += 1;
      return acc;
    },
    { in: 0, lunch_out: 0, lunch_in: 0, out: 0 } as Record<PunchType, number>,
  );

  return (
    <>
      <PageHeader
        badge="KIOSCO"
        label="PONCHES"
        title="Cada ponche,"
        pill="a la vista."
        actions={
          <AddPunchDialog
            employees={(employees ?? []).map((e) => ({ id: e.id, name: `${e.first_name} ${e.last_name} · ${e.code}` }))}
            defaultAt={isoToLocalInput(new Date().toISOString())}
            punchLunch={punchLunch}
          />
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Button asChild variant={onlyReview ? "secondary" : "default"} size="sm">
          <Link href={linkFor({ revisar: undefined })}>Por día</Link>
        </Button>
        <Button asChild variant={onlyReview ? "default" : "secondary"} size="sm">
          <Link href={linkFor({ revisar: "1" })}>
            Para revisar
            {(reviewCount ?? 0) > 0 && (
              <span className="ml-1 rounded-full bg-status-absent px-2 py-0.5 text-xs font-black text-white">{reviewCount}</span>
            )}
          </Link>
        </Button>
      </div>

      <form className="mb-4 grid gap-2 sm:grid-cols-[auto_1fr_220px_auto]">
        <div className={cn("flex items-center gap-1", onlyReview && "hidden")}>
          <Button asChild variant="ghost" size="icon" aria-label="Día anterior">
            <Link href={linkFor({ fecha: shift(-1) })}>
              <ChevronLeft />
            </Link>
          </Button>
          <Input type="date" name="fecha" defaultValue={day} max={today} className="h-10 w-40" />
          <Button asChild variant="ghost" size="icon" aria-label="Día siguiente" disabled={day >= today}>
            <Link href={linkFor({ fecha: day >= today ? day : shift(1) })}>
              <ChevronRight />
            </Link>
          </Button>
        </div>
        {onlyReview && <input type="hidden" name="revisar" value="1" />}
        <Input name="q" placeholder="Buscar empleado o código" defaultValue={str(sp.q)} className={cn("h-10", onlyReview && "sm:col-span-2")} />
        <NativeSelect name="sucursal" defaultValue={branch ?? ""}>
          <option value="">Todas las sucursales</option>
          {(branches ?? []).map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </NativeSelect>
        <Button type="submit" variant="secondary" className="h-10">
          Filtrar
        </Button>
      </form>

      {!onlyReview && (
        <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
          <span className="mr-1 inline-block font-bold first-letter:uppercase">{day === today ? "Hoy" : formatDate(day)}</span>
          {(Object.keys(counts) as PunchType[]).filter((t) => punchLunch || t === "in" || t === "out" || counts[t] > 0).map((t) => (
            <span key={t} className={cn("rounded-full px-3 py-1 text-xs font-bold", PUNCH_TYPE_TONE[t].bg, PUNCH_TYPE_TONE[t].text)}>
              {PUNCH_TYPE_LABEL[t]}: {counts[t]}
            </span>
          ))}
        </div>
      )}

      <Card className="rounded-3xl">
        <CardContent className="p-2 sm:p-4">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-28">Hora</TableHead>
                <TableHead>Empleado</TableHead>
                <TableHead>Tipo</TableHead>
                <TableHead className="hidden lg:table-cell">Fuente</TableHead>
                <TableHead className="hidden 2xl:table-cell">Sucursal</TableHead>
                <TableHead className="hidden sm:table-cell">Estado</TableHead>
                <TableHead className="w-20" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {punches.map((p) => {
                const e = p.employee;
                const type = p.type as PunchType;
                const Icon = SOURCE_ICON[p.source as keyof typeof SOURCE_ICON] ?? ScanFace;
                return (
                  <TableRow key={p.id} className={cn(p.voided && "opacity-50")}>
                    <TableCell className="font-bold tabular-nums">
                      {formatInTz(p.punched_at, "h:mm a")}
                      {onlyReview && <span className="block text-xs font-normal text-brand-muted">{formatInTz(p.punched_at, "d MMM")}</span>}
                    </TableCell>
                    <TableCell>
                      <Link href={`/empleados/${e.id}`} className="flex items-center gap-3">
                        <EmployeeAvatar url={e.photo_path ? (photos.get(e.photo_path) ?? null) : null} firstName={e.first_name} lastName={e.last_name} size="sm" />
                        <span className="min-w-0">
                          <span className="block truncate font-bold">
                            {e.first_name} {e.last_name}
                          </span>
                          <span className="text-xs text-brand-muted">{e.code}</span>
                        </span>
                      </Link>
                    </TableCell>
                    <TableCell>
                      <span className={cn("rounded-full px-2.5 py-1 text-xs font-bold", PUNCH_TYPE_TONE[type].bg, PUNCH_TYPE_TONE[type].text, p.voided && "line-through")}>
                        {PUNCH_TYPE_LABEL[type]}
                      </span>
                    </TableCell>
                    <TableCell className="hidden lg:table-cell">
                      <span className="flex items-center gap-1.5 whitespace-nowrap text-sm text-brand-muted">
                        <Icon className="size-4" />
                        {PUNCH_SOURCE_LABEL[p.source]}
                        {p.similarity !== null && <span className="text-xs">· {Math.round(p.similarity * 100)}%</span>}
                      </span>
                    </TableCell>
                    <TableCell className="hidden text-brand-muted 2xl:table-cell">{p.branch?.name}</TableCell>
                    <TableCell className="hidden sm:table-cell">
                      {p.voided ? (
                        <Chip tone="neutral">
                          <span title={p.void_reason ?? undefined}>Anulado</span>
                        </Chip>
                      ) : p.needs_review ? (
                        <span className="block max-w-48" title={p.review_note ?? undefined}>
                          <Chip tone="warn">Revisar</Chip>
                          {p.review_note && <span className="mt-1 block truncate text-xs text-brand-muted">{p.review_note}</span>}
                        </span>
                      ) : (
                        <Chip tone="good">OK</Chip>
                      )}
                    </TableCell>
                    <TableCell>
                      <PunchActions
                        punchLunch={punchLunch}
                        punch={{
                          id: p.id,
                          employeeName: `${e.first_name} ${e.last_name}`,
                          type,
                          atLocal: isoToLocalInput(p.punched_at),
                          needsReview: p.needs_review,
                          voided: p.voided,
                          evidenceUrl: p.evidence_path ? (evidence.get(p.evidence_path) ?? null) : null,
                        }}
                      />
                    </TableCell>
                  </TableRow>
                );
              })}
              {punches.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="py-10 text-center text-brand-muted">
                    {onlyReview ? "No hay ponches pendientes de revisión. ¡Todo al día!" : "No hay ponches ese día."}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
          {(rawPunches?.length ?? 0) >= MAX_ROWS && (
            <p className="p-3 text-center text-xs text-brand-muted">Se muestran los primeros {MAX_ROWS}. Usa los filtros para acotar.</p>
          )}
        </CardContent>
      </Card>
    </>
  );
}
