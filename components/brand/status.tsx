import { cn } from "@/lib/utils";

export type AttendanceStatus = "present" | "late" | "absent" | "excused" | "holiday" | "rest" | "incomplete";

const STATUS: Record<AttendanceStatus, { label: string; dot: string; chip: string }> = {
  present: { label: "Presente", dot: "bg-status-present", chip: "bg-status-present/15 text-status-present" },
  late: { label: "Tarde", dot: "bg-status-late", chip: "bg-status-late/15 text-status-late" },
  absent: { label: "Ausente", dot: "bg-status-absent", chip: "bg-status-absent/15 text-status-absent" },
  excused: { label: "Excusado", dot: "bg-status-excused", chip: "bg-status-excused/15 text-status-excused" },
  holiday: { label: "Feriado", dot: "bg-status-excused", chip: "bg-status-excused/10 text-status-excused ring-1 ring-status-excused/30" },
  rest: { label: "Descanso", dot: "bg-brand-muted", chip: "bg-brand-card-hover text-brand-muted" },
  incomplete: { label: "Incompleto", dot: "bg-status-absent", chip: "bg-status-late/10 text-status-late ring-1 ring-status-late/40" },
};

export const STATUS_LABEL: Record<AttendanceStatus, string> = Object.fromEntries(
  Object.entries(STATUS).map(([k, v]) => [k, v.label]),
) as Record<AttendanceStatus, string>;

export function StatusBadge({ status, className }: { status: AttendanceStatus; className?: string }) {
  const s = STATUS[status];
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold", s.chip, className)}>
      <span className={cn("size-2 rounded-full", s.dot)} />
      {s.label}
    </span>
  );
}

/** Chip genérico (activo/inactivo, enrolado, etc.) */
export function Chip({ tone = "neutral", children, className }: { tone?: "neutral" | "good" | "warn" | "bad" | "info"; children: React.ReactNode; className?: string }) {
  const tones = {
    neutral: "bg-brand-card-hover text-brand-muted",
    good: "bg-status-present/15 text-status-present",
    warn: "bg-status-late/15 text-status-late",
    bad: "bg-status-absent/15 text-status-absent",
    info: "bg-status-excused/15 text-status-excused",
  } as const;
  return <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold", tones[tone], className)}>{children}</span>;
}
