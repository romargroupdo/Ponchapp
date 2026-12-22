import Link from "next/link";
import { AlertTriangle, ArrowRight, Fingerprint, LogIn, MapPin, UserPlus, Users } from "lucide-react";
import { requireStaff } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/brand/typography";
import { STATUS_LABEL, type AttendanceStatus } from "@/components/brand/status";
import { ensureAttendance } from "@/lib/attendance/fresh";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { dayRangeUtc, formatInTz, todayInTz } from "@/lib/format";

export default async function DashboardPage() {
  const ctx = await requireStaff();
  const supabase = await createClient();

  let employeesQuery = supabase
    .from("employees")
    .select("id", { count: "exact" })
    .eq("company_id", ctx.company.id)
    .eq("status", "active");
  if (ctx.branchIds) employeesQuery = employeesQuery.in("branch_id", ctx.branchIds);

  const todayDate = todayInTz();
  await ensureAttendance(ctx, todayDate, todayDate);
  const { from, to } = dayRangeUtc(todayDate);
  let todayQuery = supabase
    .from("punches")
    .select("employee_id, type, punched_at")
    .eq("company_id", ctx.company.id)
    .eq("voided", false)
    .gte("punched_at", from)
    .lt("punched_at", to)
    .order("punched_at");
  if (ctx.branchIds) todayQuery = todayQuery.in("branch_id", ctx.branchIds);
  let reviewQuery = supabase
    .from("punches")
    .select("id", { count: "exact", head: true })
    .eq("company_id", ctx.company.id)
    .eq("needs_review", true)
    .eq("voided", false);
  if (ctx.branchIds) reviewQuery = reviewQuery.in("branch_id", ctx.branchIds);

  let attendanceQuery = supabase.from("attendance_days").select("status").eq("company_id", ctx.company.id).eq("work_date", todayDate);
  if (ctx.branchIds) attendanceQuery = attendanceQuery.in("branch_id", ctx.branchIds);

  const [{ data: employees, count: employeeCount }, { count: branchCount }, { data: todayPunches }, { count: reviewCount }, { data: attendance }, { count: shiftCount }] =
    await Promise.all([
      employeesQuery,
      supabase.from("branches").select("id", { count: "exact", head: true }).eq("company_id", ctx.company.id).eq("active", true),
      todayQuery,
      reviewQuery,
      attendanceQuery,
      supabase.from("employee_shifts").select("id", { count: "exact", head: true }).eq("company_id", ctx.company.id),
    ]);
  const statusCount = (attendance ?? []).reduce<Record<string, number>>((acc, a) => ((acc[a.status] = (acc[a.status] ?? 0) + 1), acc), {});
  const statusCards: { status: AttendanceStatus; tone: string; ring: string }[] = [
    { status: "present", tone: "text-status-present", ring: "bg-status-present" },
    { status: "late", tone: "text-status-late", ring: "bg-status-late" },
    { status: "absent", tone: "text-status-absent", ring: "bg-status-absent" },
    { status: "excused", tone: "text-status-excused", ring: "bg-status-excused" },
  ];

  // Último ponche de cada empleado hoy → ¿está dentro ahora?
  const last = new Map<string, string>();
  for (const p of todayPunches ?? []) last.set(p.employee_id, p.type);
  const insideNow = [...last.values()].filter((t) => t === "in" || t === "lunch_in").length;

  const ids = (employees ?? []).map((e) => e.id);
  const { data: bio } = ids.length
    ? await supabase.rpc("employee_biometric_status", { p_employee_ids: ids })
    : { data: [] };
  const enrolled = (bio ?? []).filter((b) => b.samples >= 3).length;

  const stats = [
    { label: "Empleados activos", value: employeeCount ?? 0, icon: Users },
    { label: "Con rostro enrolado", value: `${enrolled} / ${employeeCount ?? 0}`, icon: Fingerprint },
    { label: "Sucursales", value: branchCount ?? 0, icon: MapPin },
  ];
  const today = [
    { label: "Ponchearon hoy", value: last.size, icon: Fingerprint, href: "/ponches" },
    { label: "Dentro ahora", value: insideNow, icon: LogIn, href: "/ponches" },
    { label: "Para revisar", value: reviewCount ?? 0, icon: AlertTriangle, href: "/ponches?revisar=1" },
  ];

  return (
    <>
      <PageHeader
        badge="HOY"
        label={formatInTz(new Date(), "EEEE d 'de' MMMM").toUpperCase()}
        title="Tu equipo"
        pill="de un vistazo."
        description="Ponches, tardanzas y ausencias de hoy, según el turno de cada empleado."
        actions={
          <Button asChild size="lg">
            <Link href="/empleados/nuevo">
              <UserPlus /> Nuevo empleado
            </Link>
          </Button>
        }
      />

      <div className="mb-4 grid gap-4 sm:grid-cols-3">
        {today.map((s) => (
          <Link key={s.label} href={s.href} className="group">
            <Card className="rounded-3xl transition group-hover:bg-brand-card-hover">
              <CardContent className="flex items-center gap-4 p-6">
                <span
                  className={
                    s.icon === AlertTriangle && s.value > 0
                      ? "grid size-12 place-items-center rounded-2xl bg-status-absent/15 text-status-absent"
                      : "grid size-12 place-items-center rounded-2xl bg-status-present/15 text-status-present"
                  }
                >
                  <s.icon className="size-6" />
                </span>
                <div>
                  <p className="label-caps !text-[0.62rem]">{s.label}</p>
                  <p className="font-heading text-3xl font-black">{s.value}</p>
                </div>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        {stats.map((s) => (
          <Card key={s.label} className="rounded-3xl">
            <CardContent className="flex items-center gap-4 p-6">
              <span className="grid size-12 place-items-center rounded-2xl bg-brand-yellow/15 text-brand-yellow">
                <s.icon className="size-6" />
              </span>
              <div>
                <p className="label-caps !text-[0.62rem]">{s.label}</p>
                <p className="font-heading text-3xl font-black">{s.value}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="mt-6 flex items-center justify-between gap-3">
        <h2 className="font-heading text-xl font-black">Asistencia de hoy</h2>
        <Button asChild variant="ghost" size="sm">
          <Link href="/horarios">
            Ver detalle <ArrowRight />
          </Link>
        </Button>
      </div>
      {(shiftCount ?? 0) === 0 ? (
        <Card className="mt-3 rounded-3xl">
          <CardContent className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center">
            <p className="min-w-0 flex-1 text-sm text-brand-muted">
              Asigna un turno a tus empleados para ver quién llegó tarde o faltó. Sin turno, solo se cuentan las horas ponchadas.
            </p>
            <Button asChild variant="secondary">
              <Link href="/horarios/turnos">
                Ir a turnos <ArrowRight />
              </Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="mt-3 grid grid-cols-2 gap-4 lg:grid-cols-4">
          {statusCards.map((c) => (
            <Link key={c.status} href={`/horarios?estado=${c.status}`} className="group">
              <Card className="rounded-3xl transition group-hover:bg-brand-card-hover">
                <CardContent className="p-6">
                  <p className="label-caps flex items-center gap-2 !text-[0.62rem]">
                    <span className={`size-2 rounded-full ${c.ring}`} />
                    {STATUS_LABEL[c.status]}
                  </p>
                  <p className={`font-heading text-4xl font-black ${c.tone}`}>{statusCount[c.status] ?? 0}</p>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
