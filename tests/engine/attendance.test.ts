import { describe, expect, it } from "vitest";
import { computeEmployee, type EmployeeInput, type PunchDef, type ShiftDef } from "@/lib/engine/attendance";
import { allocateWeek } from "@/lib/engine/overtime";
import { buildSessions } from "@/lib/engine/pairing";
import { DEFAULT_RULES, rulesFromRows } from "@/lib/engine/rules";

const TZ = "America/Santo_Domingo"; // UTC-4, sin horario de verano
const at = (local: string) => Date.parse(`${local}:00-04:00`);
const p = (local: string, type: PunchDef["type"]): PunchDef => ({ at: at(local), type });

const dayShift: ShiftDef = {
  id: "dia",
  startMin: 8 * 60,
  endMin: 17 * 60,
  days: [1, 2, 3, 4, 5],
  lateToleranceMin: 10,
  earlyLeaveToleranceMin: 10,
  lunchMinutes: 60,
  lunchPaid: false,
};
const nightShift: ShiftDef = {
  id: "noche",
  startMin: 22 * 60,
  endMin: 6 * 60,
  days: [1, 2, 3, 4, 5],
  lateToleranceMin: 10,
  earlyLeaveToleranceMin: 10,
  lunchMinutes: 0,
  lunchPaid: true,
};

function input(partial: Partial<EmployeeInput>): EmployeeInput {
  return { hireDate: "2026-01-01", punches: [], assignments: [{ shift: dayShift, from: "2026-01-01", to: null }], leaves: [], holidays: [], ...partial };
}
function run(i: EmployeeInput, from: string, to: string, now = "2026-12-31T12:00") {
  return computeEmployee(i, { rules: DEFAULT_RULES, from, to, now: at(now), tz: TZ });
}
/** Ponches de entrada/salida para un día (sin almuerzo) */
function workDay(date: string, from: string, to: string): PunchDef[] {
  return [p(`${date}T${from}`, "in"), p(`${date}T${to}`, "out")];
}

describe("horas extra semanales", () => {
  it("1. semana de 48 h → 44 normales + 4 al 35 %", () => {
    const split = allocateWeek([600, 600, 600, 480, 600], DEFAULT_RULES); // 48 h
    const sum = (k: "regular" | "tier1" | "tier2") => split.reduce((a, s) => a + s[k], 0);
    expect(sum("regular")).toBe(44 * 60);
    expect(sum("tier1")).toBe(4 * 60);
    expect(sum("tier2")).toBe(0);
    // Las extras caen en el último día, cuando se pasa de 44
    expect(split[4]).toEqual({ regular: 6 * 60, tier1: 4 * 60, tier2: 0 });
  });

  it("2. semana de 72 h → 44 + 24 al 35 % + 4 al 100 %", () => {
    const split = allocateWeek([720, 720, 720, 720, 720, 720], DEFAULT_RULES); // 72 h
    const sum = (k: "regular" | "tier1" | "tier2") => split.reduce((a, s) => a + s[k], 0);
    expect(sum("regular")).toBe(44 * 60);
    expect(sum("tier1")).toBe(24 * 60);
    expect(sum("tier2")).toBe(4 * 60);
  });

  it("base diaria y semanal: un día de 10 h genera 2 h extra aunque la semana sea corta", () => {
    const rules = { ...DEFAULT_RULES, overtime_basis: "daily_and_weekly" as const };
    const split = allocateWeek([600, 480], rules);
    expect(split[0]).toEqual({ regular: 480, tier1: 120, tier2: 0 });
    expect(split[1]).toEqual({ regular: 480, tier1: 0, tier2: 0 });
  });

  it("el motor reparte las extras de la semana completa aunque se pida un solo día", () => {
    // Lunes a viernes 07:00–18:00 con almuerzo ponchado → 10 h por día = 50 h
    const punches = ["2026-03-02", "2026-03-03", "2026-03-04", "2026-03-05", "2026-03-06"].flatMap((d) => [
      p(`${d}T07:00`, "in"),
      p(`${d}T12:00`, "lunch_out"),
      p(`${d}T13:00`, "lunch_in"),
      p(`${d}T18:00`, "out"),
    ]);
    const [friday] = run(input({ punches }), "2026-03-06", "2026-03-06");
    expect(friday.workedMin).toBe(600);
    expect(friday.regularMin).toBe(4 * 60);
    expect(friday.otTier1Min).toBe(6 * 60);
  });
});

describe("feriados y descanso", () => {
  const holidays = [{ id: "h1", date: "2026-02-27", name: "Día de la Independencia" }];

  it("3. trabajar en feriado → minutos con recargo de feriado, fuera de las extras", () => {
    const punches = workDay("2026-02-27", "08:00", "12:00");
    const [d] = run(input({ punches, holidays }), "2026-02-27", "2026-02-27");
    expect(d.status).toBe("present");
    expect(d.workedMin).toBe(240);
    expect(d.holidayMin).toBe(240);
    expect(d.regularMin).toBe(0);
    expect(d.holidayId).toBe("h1");
  });

  it("3b. no trabajar en feriado no es ausencia", () => {
    const [d] = run(input({ holidays }), "2026-02-27", "2026-02-27");
    expect(d.status).toBe("holiday");
  });

  it("trabajar en el día de descanso → minutos de descanso", () => {
    const punches = workDay("2026-03-07", "08:00", "12:00"); // sábado
    const [d] = run(input({ punches }), "2026-03-07", "2026-03-07");
    expect(d.restDayMin).toBe(240);
    expect(d.regularMin).toBe(0);
    expect(d.lateMin).toBe(0);
  });

  it("un sábado sin trabajar aparece como descanso", () => {
    const [d] = run(input({}), "2026-03-07", "2026-03-07");
    expect(d.status).toBe("rest");
  });
});

describe("turno nocturno", () => {
  const assignments = [{ shift: nightShift, from: "2026-01-01", to: null }];

  it("4. 22:00–06:00 se asigna al día de inicio con 8 h; 8 h nocturnas (21:00–07:00)", () => {
    const punches = [p("2026-03-02T22:00", "in"), p("2026-03-03T06:00", "out")];
    const days = run(input({ punches, assignments }), "2026-03-02", "2026-03-03");
    const monday = days.find((d) => d.date === "2026-03-02")!;
    expect(monday.workedMin).toBe(480);
    expect(monday.nightMin).toBe(480);
    expect(monday.status).toBe("present");
    expect(monday.lateMin).toBe(0);
    expect(monday.earlyLeaveMin).toBe(0);
    // El martes no tiene horas propias: no ha empezado su turno de las 22:00 ni hay ponches
    expect(days.find((d) => d.date === "2026-03-03")?.workedMin ?? 0).toBe(0);
  });

  it("5. cruza la medianoche y el día siguiente es feriado → solo las horas de después de las 00:00 son de feriado", () => {
    const punches = [p("2026-02-26T22:00", "in"), p("2026-02-27T06:00", "out")];
    const holidays = [{ id: "h1", date: "2026-02-27", name: "Independencia" }];
    const [thu] = run(input({ punches, assignments, holidays }), "2026-02-26", "2026-02-26");
    expect(thu.workedMin).toBe(480);
    expect(thu.holidayMin).toBe(360);
    expect(thu.nightMin).toBe(480);
    expect(thu.regularMin).toBe(120);
  });

  it("si entra tarde pasada la medianoche, sigue contando para el día en que inicia el turno", () => {
    const punches = [p("2026-03-03T00:30", "in"), p("2026-03-03T06:00", "out")];
    const days = run(input({ punches, assignments }), "2026-03-02", "2026-03-03");
    const monday = days.find((d) => d.date === "2026-03-02")!;
    expect(monday.workedMin).toBe(330);
    expect(monday.status).toBe("late");
    expect(monday.lateMin).toBe(150);
  });
});

describe("ausencias, tardanzas y ponches incompletos", () => {
  it("6. ausencia sin excusa vs. licencia pagada", () => {
    const leaves = [{ id: "l1", start: "2026-03-03", end: "2026-03-03", paid: true }];
    const days = run(input({ leaves }), "2026-03-02", "2026-03-03");
    expect(days.find((d) => d.date === "2026-03-02")!.status).toBe("absent");
    const tue = days.find((d) => d.date === "2026-03-03")!;
    expect(tue.status).toBe("excused");
    expect(tue.leaveId).toBe("l1");
  });

  it("7. tardanza dentro de la tolerancia no cuenta; fuera sí; salida temprana", () => {
    const punches = [
      ...workDay("2026-03-02", "08:09", "17:00"),
      ...workDay("2026-03-03", "08:25", "17:00"),
      ...workDay("2026-03-04", "08:00", "16:30"),
      ...workDay("2026-03-05", "08:00", "16:55"),
    ];
    const days = run(input({ punches }), "2026-03-02", "2026-03-05");
    const by = (d: string) => days.find((x) => x.date === d)!;
    expect(by("2026-03-02")).toMatchObject({ status: "present", lateMin: 0 });
    expect(by("2026-03-03")).toMatchObject({ status: "late", lateMin: 25 });
    expect(by("2026-03-04")).toMatchObject({ status: "present", earlyLeaveMin: 30 });
    expect(by("2026-03-05")).toMatchObject({ earlyLeaveMin: 0 });
  });

  it("8. entrada sin salida → incompleta, requiere revisión", () => {
    const punches = [p("2026-03-02T08:00", "in"), p("2026-03-03T08:00", "in"), p("2026-03-03T17:00", "out")];
    const days = run(input({ punches }), "2026-03-02", "2026-03-03");
    const mon = days.find((d) => d.date === "2026-03-02")!;
    expect(mon.status).toBe("incomplete");
    expect(mon.workedMin).toBe(0);
    expect(mon.issues).toContain("Falta la salida");
    expect(days.find((d) => d.date === "2026-03-03")!.status).toBe("present");
  });

  it("la jornada de hoy sin salida está en curso, no incompleta, y cuenta las horas hasta ahora", () => {
    const punches = [p("2026-03-02T08:00", "in")];
    const [d] = run(input({ punches }), "2026-03-02", "2026-03-02", "2026-03-02T11:30");
    expect(d.status).toBe("present");
    expect(d.open).toBe(true);
    expect(d.workedMin).toBe(210);
  });

  it("hoy antes de la hora de entrada (más la tolerancia) todavía no es ausencia", () => {
    expect(run(input({}), "2026-03-02", "2026-03-02", "2026-03-02T08:05")).toEqual([]);
    expect(run(input({}), "2026-03-02", "2026-03-02", "2026-03-02T08:30")[0].status).toBe("absent");
  });

  it("no devuelve días antes del ingreso ni días futuros", () => {
    const days = run(input({ hireDate: "2026-03-04" }), "2026-03-02", "2026-03-10", "2026-03-05T12:00");
    expect(days.map((d) => d.date)).toEqual(["2026-03-04", "2026-03-05"]);
  });
});

describe("almuerzo", () => {
  it("almuerzo ponchado no pagado se descuenta", () => {
    const punches = [p("2026-03-02T08:00", "in"), p("2026-03-02T12:00", "lunch_out"), p("2026-03-02T12:45", "lunch_in"), p("2026-03-02T17:00", "out")];
    const [d] = run(input({ punches }), "2026-03-02", "2026-03-02");
    expect(d.workedMin).toBe(8 * 60 + 15);
    expect(d.lunchMin).toBe(45);
  });

  it("si no ponchó el almuerzo y trabajó 6 h o más, se descuenta el del turno con aviso", () => {
    const [d] = run(input({ punches: workDay("2026-03-02", "08:00", "17:00") }), "2026-03-02", "2026-03-02");
    expect(d.workedMin).toBe(480);
    expect(d.lunchMin).toBe(60);
    expect(d.issues).toContain("Almuerzo descontado: no lo ponchó");
  });

  it("si la empresa no poncha el almuerzo, se descuenta igual pero sin aviso", () => {
    const [d] = computeEmployee(input({ punches: workDay("2026-03-02", "08:00", "17:00") }), {
      rules: DEFAULT_RULES, punchLunch: false, from: "2026-03-02", to: "2026-03-02", now: at("2026-12-31T12:00"), tz: TZ,
    });
    expect(d.workedMin).toBe(480);
    expect(d.lunchMin).toBe(60);
    expect(d.issues).toEqual([]);
  });

  it("almuerzo pagado: el tiempo de almuerzo cuenta como trabajado (hasta lo del turno)", () => {
    const shift = { ...dayShift, lunchPaid: true, lunchMinutes: 30 };
    const punches = [p("2026-03-02T08:00", "in"), p("2026-03-02T12:00", "lunch_out"), p("2026-03-02T12:45", "lunch_in"), p("2026-03-02T17:00", "out")];
    const [d] = run(input({ punches, assignments: [{ shift, from: "2026-01-01", to: null }] }), "2026-03-02", "2026-03-02");
    expect(d.workedMin).toBe(8 * 60 + 15 + 30);
  });
});

describe("emparejamiento", () => {
  it("salida sin entrada queda marcada", () => {
    const s = buildSessions([{ t: 1000, type: "out" }]);
    expect(s[0].issues).toContain("Salida sin entrada");
  });
  it("entrada repetida cierra la anterior como incompleta", () => {
    const s = buildSessions([{ t: 0, type: "in" }, { t: 1000, type: "in" }]);
    expect(s).toHaveLength(2);
    expect(s[0].issues).toContain("Falta la salida");
  });
});

describe("reglas", () => {
  it("usa los valores por defecto y reporta claves inválidas", () => {
    const { rules, invalid } = rulesFromRows([
      { key: "weekly_max_hours", value: 40 },
      { key: "night_surcharge_pct", value: "mucho" },
      { key: "clave_desconocida", value: 1 },
    ]);
    expect(rules.weekly_max_hours).toBe(40);
    expect(rules.night_surcharge_pct).toBe(15);
    expect(invalid).toEqual(["night_surcharge_pct"]);
  });
});
