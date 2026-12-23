import { z } from "zod";
import { isValidCedula, normalizeCedula } from "@/lib/format";

// Mensajes de error de Zod en español
z.config(z.locales.es());

/** Texto obligatorio con mensaje claro cuando falta. */
const req = (message: string) => z.string({ error: message }).trim().min(1, message);

const optionalText = (max = 200) =>
  z
    .string()
    .trim()
    .max(max, `Máximo ${max} caracteres`)
    .optional()
    .transform((v) => (v ? v : null));

const optionalUuid = z
  .string()
  .uuid("Selección inválida")
  .optional()
  .transform((v) => v ?? null);

export const companySchema = z.object({
  name: req("Escribe el nombre de la empresa").min(2, "Escribe el nombre de la empresa").max(120),
  rnc: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v.replace(/\D/g, "") : null))
    .refine((v) => v === null || /^[0-9]{9,11}$/.test(v), "El RNC debe tener 9 dígitos (u 11 si es cédula)"),
});

export const onboardingSchema = companySchema.extend({
  branchName: req("Escribe el nombre de la sucursal").min(2, "Escribe el nombre de la sucursal").max(120),
});

export const companySettingsSchema = companySchema.extend({
  payFrequency: z.enum(["weekly", "biweekly", "monthly"], { error: "Elige la frecuencia" }),
  faceMatchThreshold: z.coerce.number({ error: "Escribe el umbral" }).min(0.3, "Mínimo 0.30").max(0.95, "Máximo 0.95"),
  // Casillas: solo llegan en el formulario si están marcadas
  requireBlink: z.literal("on").optional().transform((v) => v === "on"),
  punchLunch: z.literal("on").optional().transform((v) => v === "on"),
});

export const branchSchema = z.object({
  id: optionalUuid,
  name: req("Escribe el nombre").min(2, "Escribe el nombre").max(120),
  address: optionalText(200),
  phone: optionalText(30),
  active: z
    .string()
    .optional()
    .transform((v) => v !== "false"),
});

export const catalogItemSchema = z.object({
  id: optionalUuid,
  name: req("Escribe el nombre").min(2, "Escribe el nombre").max(80),
});

export const memberSchema = z
  .object({
    email: req("Escribe el correo").toLowerCase().email("Correo inválido"),
    fullName: req("Escribe el nombre").min(2, "Escribe el nombre").max(120),
    role: z.enum(["admin", "supervisor", "employee"], { error: "Elige el rol" }),
    branchId: optionalUuid,
    employeeId: optionalUuid,
    password: z
      .string()
      .optional()
      .transform((v) => v || null)
      .refine((v) => v === null || v.length >= 10, "La contraseña debe tener al menos 10 caracteres"),
  })
  .refine((v) => v.role !== "supervisor" || v.branchId, { message: "Elige la sucursal", path: ["branchId"] })
  .refine((v) => v.role !== "employee" || v.employeeId, { message: "Elige el empleado", path: ["employeeId"] });

export const employeeSchema = z.object({
  id: optionalUuid,
  code: req("Escribe el código").max(20),
  firstName: req("Escribe el nombre").max(80),
  lastName: req("Escribe el apellido").max(80),
  cedula: req("Escribe la cédula")
    .transform(normalizeCedula)
    .refine((v) => v.length === 11, "La cédula debe tener 11 dígitos")
    .refine(isValidCedula, "La cédula no es válida (dígito verificador)"),
  phone: optionalText(30),
  email: z
    .string()
    .trim()
    .optional()
    .transform((v) => v || null)
    .refine((v) => v === null || z.string().email().safeParse(v).success, "Correo inválido"),
  branchId: z.string({ error: "Elige la sucursal" }).uuid("Elige la sucursal"),
  departmentId: optionalUuid,
  positionId: optionalUuid,
  hireDate: z.string({ error: "Elige la fecha de ingreso" }).regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida"),
  status: z.enum(["active", "inactive"]).default("active"),
});

export const compensationSchema = z.object({
  payType: z.enum(["hourly", "piece", "mixed"], { error: "Elige el tipo de pago" }),
  hourlyRate: z.coerce.number({ error: "Escribe la tarifa" }).min(0, "No puede ser negativa").max(100000, "Tarifa demasiado alta"),
  bankId: z
    .string()
    .optional()
    .transform((v) => (v ? Number(v) : null)),
  bankAccountType: z
    .enum(["savings", "checking"])
    .optional()
    .transform((v) => v ?? null),
  /** Vacío = no cambiar la cuenta guardada */
  bankAccount: z
    .string()
    .optional()
    .transform((v) => (v ? v.replace(/[\s-]/g, "") : null))
    .refine((v) => v === null || /^[0-9]{4,30}$/.test(v), "Solo dígitos (4 a 30)"),
});

export const pinSchema = z.object({
  pin: z.string({ error: "Escribe el PIN" }).regex(/^[0-9]{4,6}$/, "El PIN debe tener entre 4 y 6 dígitos"),
});

export const FACE_POSES = ["front", "left", "right", "up", "down"] as const;
export type FacePose = (typeof FACE_POSES)[number];

export const enrollSchema = z.object({
  employeeId: z.string().uuid(),
  modelVersion: z.string().min(1).max(40),
  samples: z
    .array(
      z.object({
        pose: z.enum(FACE_POSES),
        quality: z.number().min(0).max(1),
        embedding: z
          .array(z.number().finite())
          .length(1024, "Vector inválido"),
      }),
    )
    .min(3, "Se requieren al menos 3 muestras")
    .max(5, "Máximo 5 muestras"),
});

// ─── Kioscos y ponches ─────────────────────────────────────────────────────
export const devicePinSchema = z
  .string({ error: "Escribe el PIN" })
  .regex(/^[0-9]{4,8}$/, "El PIN debe tener entre 4 y 8 dígitos");

export const deviceSchema = z.object({
  name: req("Escribe un nombre").min(2, "Escribe un nombre").max(60),
  branchId: z.string({ error: "Elige la sucursal" }).uuid("Elige la sucursal"),
  pin: devicePinSchema,
});

export const deviceResetSchema = z.object({
  id: z.string().uuid(),
  pin: z.union([z.literal("").transform(() => undefined), devicePinSchema]).optional(),
});

const punchType = z.enum(["in", "lunch_out", "lunch_in", "out"], { error: "Elige el tipo" });
const localDateTime = z
  .string({ error: "Elige fecha y hora" })
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Fecha y hora inválidas");
const reason = req("Escribe el motivo").min(3, "Escribe el motivo").max(300);

export const correctPunchSchema = z.object({
  id: z.string().uuid(),
  at: localDateTime,
  type: punchType,
  reason,
});

export const staffPunchSchema = z.object({
  employeeId: z.string({ error: "Elige el empleado" }).uuid("Elige el empleado"),
  at: localDateTime,
  type: punchType,
  reason,
});

export const voidPunchSchema = z.object({ id: z.string().uuid(), reason });
export const reviewPunchSchema = z.object({ id: z.string().uuid(), note: z.string().trim().max(300).optional() });

// ─── Horarios y asistencia ─────────────────────────────────────────────────
const time = (msg: string) => z.string({ error: msg }).regex(/^([01]\d|2[0-3]):[0-5]\d$/, msg);
const isoDate = (msg: string) => z.string({ error: msg }).regex(/^\d{4}-\d{2}-\d{2}$/, msg);
const minutes = (label: string, max: number) =>
  z.coerce.number({ error: `Escribe ${label}` }).int("Usa minutos enteros").min(0, "No puede ser negativo").max(max, `Máximo ${max} minutos`);

export const SHIFT_COLORS = ["yellow", "blue", "green", "red", "purple"] as const;

export const shiftSchema = z
  .object({
    id: optionalUuid,
    name: req("Escribe un nombre").min(2, "Escribe un nombre").max(60),
    startTime: time("Hora de entrada inválida"),
    endTime: time("Hora de salida inválida"),
    days: z.array(z.coerce.number().int().min(0).max(6)).min(1, "Elige al menos un día"),
    lateToleranceMin: minutes("la tolerancia", 120),
    earlyLeaveToleranceMin: minutes("la tolerancia", 120),
    lunchMinutes: minutes("los minutos de almuerzo", 180),
    lunchPaid: z.boolean(),
    color: z.enum(SHIFT_COLORS).default("yellow"),
  })
  .refine((s) => s.startTime !== s.endTime, { path: ["endTime"], message: "La salida debe ser distinta de la entrada" });

export const assignShiftSchema = z.object({
  employeeIds: z.array(z.string().uuid()).min(1, "Elige al menos un empleado"),
  shiftId: z.union([z.literal("none").transform(() => null), z.string().uuid("Elige el turno")], { error: "Elige el turno" }),
  from: isoDate("Elige la fecha"),
});

export const LEAVE_TYPES = ["vacation", "medical", "permission", "maternity", "other"] as const;

export const leaveSchema = z
  .object({
    id: optionalUuid,
    employeeId: z.string({ error: "Elige el empleado" }).uuid("Elige el empleado"),
    type: z.enum(LEAVE_TYPES, { error: "Elige el tipo" }),
    startDate: isoDate("Elige la fecha de inicio"),
    endDate: isoDate("Elige la fecha de fin"),
    paid: z.boolean(),
    note: optionalText(300),
  })
  .refine((l) => l.endDate >= l.startDate, { path: ["endDate"], message: "El fin no puede ser antes del inicio" });

export const holidaySchema = z.object({
  id: optionalUuid,
  date: isoDate("Elige la fecha"),
  name: req("Escribe el nombre").min(2, "Escribe el nombre").max(80),
  surchargePct: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? Number(v) : null))
    .refine((v) => v === null || (Number.isFinite(v) && v >= 0 && v <= 300), "Entre 0 y 300 %"),
});

// ─── Producción ────────────────────────────────────────────────────────────
const money = (label: string, max: number) =>
  z.coerce.number({ error: `Escribe ${label}` }).min(0, "No puede ser negativo").max(max, "Valor demasiado grande");

export const productionItemSchema = z.object({
  id: optionalUuid,
  code: req("Escribe un código")
    .max(20, "Máximo 20 caracteres")
    .regex(/^[A-Za-z0-9._-]+$/, "Solo letras, números, punto, guion y guion bajo (sin espacios)")
    .transform((v) => v.toUpperCase()),
  name: req("Escribe el nombre").min(2, "Escribe el nombre").max(80),
  unit: req("Escribe la unidad").max(20),
  ratePerUnit: money("la tarifa", 1_000_000).refine((v) => Math.round(v * 10000) / 10000 === v, "Máximo 4 decimales"),
});

const quantity = z.coerce
  .number({ error: "Escribe la cantidad" })
  .positive("La cantidad debe ser mayor que 0")
  .max(1_000_000, "Cantidad demasiado grande")
  .refine((v) => Math.round(v * 100) / 100 === v, "Máximo 2 decimales");

export const productionEntrySchema = z.object({
  id: optionalUuid,
  employeeId: z.string({ error: "Elige el empleado" }).uuid("Elige el empleado"),
  itemId: z.string({ error: "Elige el producto" }).uuid("Elige el producto"),
  workDate: isoDate("Elige la fecha"),
  quantity,
  note: optionalText(200),
});

export const productionGoalSchema = z
  .object({
    id: optionalUuid,
    itemId: z.string({ error: "Elige el producto" }).uuid("Elige el producto"),
    scope: z.enum(["all", "department", "employee"], { error: "Elige a quién aplica" }),
    departmentId: optionalUuid,
    employeeId: optionalUuid,
    dailyTargetQty: quantity,
    bonusType: z.enum(["fixed", "percent"], { error: "Elige el tipo de bono" }),
    bonusValue: money("el bono", 1_000_000),
    validFrom: isoDate("Elige desde cuándo"),
    validTo: z
      .string()
      .optional()
      .transform((v) => v || null)
      .refine((v) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(v), "Fecha inválida"),
  })
  .refine((g) => g.scope !== "department" || g.departmentId, { path: ["departmentId"], message: "Elige el departamento" })
  .refine((g) => g.scope !== "employee" || g.employeeId, { path: ["employeeId"], message: "Elige el empleado" })
  .refine((g) => g.bonusType !== "percent" || g.bonusValue <= 300, { path: ["bonusValue"], message: "Máximo 300 %" })
  .refine((g) => !g.validTo || g.validTo >= g.validFrom, { path: ["validTo"], message: "Debe ser después del inicio" });

// ─── Nómina ────────────────────────────────────────────────────────────────
const amount = (label: string) =>
  z.coerce
    .number({ error: `Escribe ${label}` })
    .positive(`${label[0].toUpperCase()}${label.slice(1)} debe ser mayor que 0`)
    .max(10_000_000, "Monto demasiado grande")
    .refine((v) => Math.round(v * 100) / 100 === v, "Máximo 2 decimales");
const optionalDate = z
  .string()
  .optional()
  .transform((v) => v || null)
  .refine((v) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(v), "Fecha inválida");
const checkbox = z
  .union([z.literal("on"), z.literal("true"), z.boolean()])
  .optional()
  .transform((v) => v === "on" || v === "true" || v === true);

export const payrollRunSchema = z
  .object({
    periodStart: isoDate("Elige el inicio del período"),
    periodEnd: isoDate("Elige el fin del período"),
    branchId: optionalUuid,
    payDate: optionalDate,
    note: optionalText(300),
  })
  .refine((r) => r.periodEnd >= r.periodStart, { path: ["periodEnd"], message: "Debe ser igual o posterior al inicio" })
  .refine((r) => (Date.parse(r.periodEnd) - Date.parse(r.periodStart)) / 86_400_000 <= 31, { path: ["periodEnd"], message: "Un período no puede pasar de 31 días" });

export const payrollAdjustmentSchema = z.object({
  runId: z.string().uuid(),
  employeeId: z.string({ error: "Elige el empleado" }).uuid("Elige el empleado"),
  kind: z.enum(["income", "deduction"], { error: "Elige si suma o resta" }),
  description: req("Escribe la descripción").min(2, "Escribe la descripción").max(80),
  amount: amount("el monto"),
  affectsTss: checkbox,
  affectsIsr: checkbox,
});

export const loanSchema = z
  .object({
    employeeId: z.string({ error: "Elige el empleado" }).uuid("Elige el empleado"),
    kind: z.enum(["loan", "advance"], { error: "Elige el tipo" }),
    principal: amount("el monto"),
    installments: z.coerce.number({ error: "Escribe las cuotas" }).int("Número entero").min(1, "Mínimo 1").max(120, "Máximo 120"),
    startDate: isoDate("Elige desde cuándo se descuenta"),
    note: optionalText(200),
  })
  .transform((l) => (l.kind === "advance" ? { ...l, installments: 1 } : l));

export const payConceptSchema = z.object({
  id: optionalUuid,
  code: req("Escribe un código")
    .max(20, "Máximo 20 caracteres")
    .transform((v) => v.toUpperCase().replace(/[^A-Z0-9_]/g, "_"))
    .refine((v) => v.length >= 2, "Mínimo 2 caracteres"),
  name: req("Escribe el nombre").min(2, "Escribe el nombre").max(60),
  kind: z.enum(["income", "deduction"], { error: "Elige si es ingreso o descuento" }),
  affectsTss: checkbox,
  affectsIsr: checkbox,
});

export const employeeConceptSchema = z
  .object({
    id: optionalUuid,
    employeeId: z.string({ error: "Elige el empleado" }).uuid("Elige el empleado"),
    conceptId: z.string({ error: "Elige el concepto" }).uuid("Elige el concepto"),
    amount: amount("el monto"),
    validFrom: isoDate("Elige desde cuándo"),
    validTo: optionalDate,
    note: optionalText(200),
  })
  .refine((c) => !c.validTo || c.validTo >= c.validFrom, { path: ["validTo"], message: "Debe ser después del inicio" });

export const payrollPaymentSchema = z.object({
  runId: z.string().uuid(),
  itemId: optionalUuid,
  method: z.enum(["transfer", "cash", "check"], { error: "Elige cómo se pagó" }),
  reference: optionalText(80),
  paidAt: isoDate("Elige la fecha del pago"),
});
