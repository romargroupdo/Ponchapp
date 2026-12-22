import { describe, expect, it } from "vitest";
import { isNetworkError, syncOutcome } from "@/lib/kiosk/offline-queue";

describe("syncOutcome", () => {
  it("quita de la cola los ponches que el servidor ya decidió", () => {
    for (const status of ["ok", "duplicate", "no_match", "ambiguous", "expired"]) {
      expect(syncOutcome(200, { status })).toBe("done");
    }
    // Solicitud inválida: reintentar nunca va a funcionar
    expect(syncOutcome(400, { status: "error" })).toBe("done");
  });

  it("reintenta ante errores del servidor o respuestas raras", () => {
    expect(syncOutcome(500, { status: "error" })).toBe("retry");
    expect(syncOutcome(502, null)).toBe("retry");
    expect(syncOutcome(429, null)).toBe("retry");
    expect(syncOutcome(200, null)).toBe("retry");
  });

  it("se detiene si el kiosco ya no está vinculado", () => {
    expect(syncOutcome(401, { status: "error" })).toBe("stop");
  });
});

describe("isNetworkError", () => {
  it("reconoce la falta de red y el tiempo de espera agotado", () => {
    expect(isNetworkError(new TypeError("Failed to fetch"))).toBe(true);
    expect(isNetworkError(new DOMException("timeout", "TimeoutError"))).toBe(true);
    expect(isNetworkError(new DOMException("aborted", "AbortError"))).toBe(true);
  });
  it("no confunde un error de la respuesta con falta de red", () => {
    expect(isNetworkError(new SyntaxError("Unexpected token <"))).toBe(false);
  });
});
