import { cn } from "@/lib/utils";
import { initials } from "@/lib/format";

export function EmployeeAvatar({
  url,
  firstName,
  lastName,
  size = "md",
  className,
}: {
  url: string | null;
  firstName: string;
  lastName: string;
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
}) {
  const s = { sm: "size-9 text-xs", md: "size-11 text-sm", lg: "size-20 text-xl", xl: "size-32 text-3xl" }[size];
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element -- URL firmada temporal de Storage privado
    <img src={url} alt={`${firstName} ${lastName}`} className={cn("shrink-0 rounded-2xl object-cover", s, className)} />
  ) : (
    <span className={cn("grid shrink-0 place-items-center rounded-2xl bg-brand-card-hover font-black text-brand-label", s, className)}>
      {initials(firstName, lastName)}
    </span>
  );
}
