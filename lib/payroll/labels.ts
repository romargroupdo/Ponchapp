export type PayrollStatus = "draft" | "review" | "approved" | "paid" | "voided";

export const PAYROLL_STATUS_LABEL: Record<PayrollStatus, string> = {
  draft: "Borrador",
  review: "En revisión",
  approved: "Aprobada",
  paid: "Pagada",
  voided: "Anulada",
};
export const PAYROLL_STATUS_TONE: Record<PayrollStatus, "neutral" | "good" | "warn" | "bad" | "info"> = {
  draft: "neutral",
  review: "warn",
  approved: "info",
  paid: "good",
  voided: "bad",
};
export const FREQUENCY_LABEL = { weekly: "Semanal", biweekly: "Quincenal", monthly: "Mensual" } as const;
export const PAYMENT_METHOD_LABEL = { transfer: "Transferencia", cash: "Efectivo", check: "Cheque" } as const;
export const PAY_TYPE_LABEL = { hourly: "Por hora", piece: "A destajo", mixed: "Mixto" } as const;
export const LOAN_KIND_LABEL = { loan: "Préstamo", advance: "Avance" } as const;
export const LOAN_STATUS_LABEL = { active: "Activo", paid: "Saldado", cancelled: "Cancelado" } as const;
