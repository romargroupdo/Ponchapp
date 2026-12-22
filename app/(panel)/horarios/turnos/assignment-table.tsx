"use client";

import { useMemo, useState } from "react";
import { CalendarPlus, Search } from "lucide-react";
import { ActionForm, Field, NativeSelect, SubmitButton } from "@/components/forms";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Chip } from "@/components/brand/status";
import { formatDate } from "@/lib/format";
import { formatTime, SHIFT_COLOR_CLASS } from "@/lib/schedules";
import { assignShift } from "../actions";

type Row = {
  id: string;
  name: string;
  code: string;
  branch: string;
  currentShiftId: string | null;
  nextShiftId: string | null;
  nextFrom: string | null;
};
type ShiftOption = { id: string; name: string; color: string; start: string; end: string };

function ShiftChip({ shift }: { shift?: { name: string; color: string } }) {
  if (!shift) return <span className="text-sm text-brand-muted">Sin turno</span>;
  const c = SHIFT_COLOR_CLASS[shift.color] ?? SHIFT_COLOR_CLASS.yellow;
  return <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${c.chip}`}>{shift.name}</span>;
}

export function AssignmentTable({
  rows,
  shifts,
  allShifts,
  today,
}: {
  rows: Row[];
  shifts: ShiftOption[];
  allShifts: Record<string, { name: string; color: string }>;
  today: string;
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? rows.filter((r) => `${r.name} ${r.code} ${r.branch}`.toLowerCase().includes(q)) : rows;
  }, [rows, query]);

  const allVisibleSelected = visible.length > 0 && visible.every((r) => selected.has(r.id));
  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const toggleAll = () =>
    setSelected((prev) => {
      const next = new Set(prev);
      visible.forEach((r) => (allVisibleSelected ? next.delete(r.id) : next.add(r.id)));
      return next;
    });

  const withoutShift = rows.filter((r) => !r.currentShiftId).length;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-brand-muted" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar empleado…" className="pl-9" aria-label="Buscar empleado" />
        </div>
        {withoutShift > 0 && <Chip tone="warn">{withoutShift} sin turno</Chip>}
        <Button size="lg" disabled={selected.size === 0 || shifts.length === 0} onClick={() => setOpen(true)}>
          <CalendarPlus /> Asignar turno{selected.size ? ` (${selected.size})` : ""}
        </Button>
      </div>

      <Card className="overflow-hidden rounded-3xl p-0">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-brand-line text-left">
              <th className="w-12 px-4 py-3">
                <input type="checkbox" className="size-4" checked={allVisibleSelected} onChange={toggleAll} aria-label="Seleccionar todos" />
              </th>
              <th className="label-caps px-2 py-3 !text-[0.68rem]">Empleado</th>
              <th className="label-caps hidden px-2 py-3 !text-[0.68rem] md:table-cell">Sucursal</th>
              <th className="label-caps px-2 py-3 !text-[0.68rem]">Turno actual</th>
              <th className="label-caps hidden px-4 py-3 !text-[0.68rem] lg:table-cell">Próximo cambio</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((r) => (
              <tr
                key={r.id}
                onClick={() => toggle(r.id)}
                className={`cursor-pointer border-b border-brand-line/60 last:border-0 hover:bg-brand-card-hover ${selected.has(r.id) ? "bg-brand-yellow/5" : ""}`}
              >
                <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                  <input type="checkbox" className="size-4" checked={selected.has(r.id)} onChange={() => toggle(r.id)} aria-label={`Seleccionar a ${r.name}`} />
                </td>
                <td className="px-2 py-3">
                  <p className="font-bold">{r.name}</p>
                  <p className="text-xs text-brand-muted">{r.code}</p>
                </td>
                <td className="hidden px-2 py-3 text-brand-muted md:table-cell">{r.branch}</td>
                <td className="px-2 py-3">
                  <ShiftChip shift={r.currentShiftId ? allShifts[r.currentShiftId] : undefined} />
                </td>
                <td className="hidden px-4 py-3 text-brand-muted lg:table-cell">
                  {r.nextFrom ? (
                    <span className="inline-flex items-center gap-2">
                      {formatDate(r.nextFrom)} → <ShiftChip shift={r.nextShiftId ? allShifts[r.nextShiftId] : undefined} />
                    </span>
                  ) : (
                    "—"
                  )}
                </td>
              </tr>
            ))}
            {visible.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-brand-muted">
                  {rows.length === 0 ? "No hay empleados activos." : "Ningún empleado coincide con la búsqueda."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="rounded-3xl sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-heading text-2xl font-black">Asignar turno</DialogTitle>
            <DialogDescription>
              {selected.size} empleado{selected.size === 1 ? "" : "s"} seleccionado{selected.size === 1 ? "" : "s"}. Si eliges una fecha pasada, la asistencia desde ese día se recalcula.
            </DialogDescription>
          </DialogHeader>
          <ActionForm
            action={assignShift}
            className="space-y-4"
            onSuccess={() => {
              setOpen(false);
              setSelected(new Set());
            }}
          >
            {({ errors, pending }) => (
              <>
                {[...selected].map((id) => (
                  <input key={id} type="hidden" name="employeeIds" value={id} />
                ))}
                <Field label="Turno" htmlFor="a-shift" error={errors.shiftId}>
                  <NativeSelect id="a-shift" name="shiftId" defaultValue="">
                    <option value="" disabled>
                      Elige…
                    </option>
                    {shifts.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} · {formatTime(s.start)} – {formatTime(s.end)}
                      </option>
                    ))}
                    <option value="none">Quitar turno (sin horario)</option>
                  </NativeSelect>
                </Field>
                <Field label="Desde" htmlFor="a-from" error={errors.from}>
                  <Input id="a-from" name="from" type="date" defaultValue={today} />
                </Field>
                <SubmitButton pending={pending} className="w-full">
                  Asignar
                </SubmitButton>
              </>
            )}
          </ActionForm>
        </DialogContent>
      </Dialog>
    </div>
  );
}
