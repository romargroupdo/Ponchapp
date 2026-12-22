import { describe, expect, it } from "vitest";
import { formatCedula, formatMoney, isValidCedula } from "@/lib/format";

describe("cédula", () => {
  it("formatea 11 dígitos", () => {
    expect(formatCedula("40200000011")).toBe("402-0000001-1");
  });
  it("valida el dígito verificador (Luhn)", () => {
    // 001-0000001-? → dígito calculado
    expect(isValidCedula("00100000017")).toBe(true);
    expect(isValidCedula("00100000018")).toBe(false);
    expect(isValidCedula("123")).toBe(false);
  });
});

describe("dinero", () => {
  it("usa RD$ y dos decimales", () => {
    expect(formatMoney(1234.5)).toMatch(/RD\$1,234\.50/);
  });
});

import { dayRangeUtc, isoToLocalInput, localInputToIso, todayInTz } from "@/lib/format";

describe("zona horaria de Santo Domingo (UTC-4, sin horario de verano)", () => {
  it("rango de un día local en UTC", () => {
    expect(dayRangeUtc("2026-12-20")).toEqual({ from: "2026-12-20T04:00:00.000Z", to: "2026-12-21T04:00:00.000Z" });
  });
  it("convierte datetime-local ↔ ISO", () => {
    expect(localInputToIso("2026-12-20T08:05")).toBe("2026-12-20T12:05:00.000Z");
    expect(isoToLocalInput("2026-12-20T12:05:00.000Z")).toBe("2026-12-20T08:05");
  });
  it("el día local cambia a medianoche local (04:00 UTC)", () => {
    expect(todayInTz(undefined, new Date("2026-12-21T03:59:00Z"))).toBe("2026-12-20");
    expect(todayInTz(undefined, new Date("2026-12-21T04:00:00Z"))).toBe("2026-12-21");
  });
});
