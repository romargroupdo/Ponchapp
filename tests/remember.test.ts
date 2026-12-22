import { describe, expect, it } from "vitest";
import { TEMP_SESSION_COOKIE, isTempSession, sessionCookieOptions } from "@/lib/supabase/remember";

describe("mantener sesión iniciada", () => {
  const opts = { path: "/", maxAge: 34_560_000 };

  it("conserva el vencimiento largo si se mantiene la sesión", () => {
    expect(isTempSession([])).toBe(false);
    expect(sessionCookieOptions(opts, false)).toEqual(opts);
  });

  it("quita el vencimiento en una sesión temporal", () => {
    expect(isTempSession([{ name: TEMP_SESSION_COOKIE, value: "1" }])).toBe(true);
    expect(sessionCookieOptions({ ...opts, expires: new Date() }, true)).toEqual({ path: "/" });
  });

  it("no toca los borrados: cerrar sesión debe seguir borrando las cookies", () => {
    expect(sessionCookieOptions({ path: "/", maxAge: 0 }, true)).toEqual({ path: "/", maxAge: 0 });
  });
});
