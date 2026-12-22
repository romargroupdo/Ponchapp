/**
 * "Mantener sesión iniciada": Supabase guarda sus cookies por 400 días. Si la persona
 * desmarca la casilla, esta cookie marcadora (que también se borra al cerrar el navegador)
 * hace que las de la sesión se escriban sin vencimiento, o sea, solo hasta cerrar el navegador.
 * Hay que aplicarlo en los tres clientes (servidor, proxy y navegador): cualquiera de ellos
 * puede renovar la sesión y volver a escribir las cookies.
 */
export const TEMP_SESSION_COOKIE = "ponchapp-sesion-temporal";

export function isTempSession(cookies: { name: string; value: string }[]): boolean {
  return cookies.some((c) => c.name === TEMP_SESSION_COOKIE && c.value === "1");
}

/** Quita el vencimiento a las cookies de una sesión temporal (los borrados, maxAge 0, no se tocan) */
export function sessionCookieOptions<T extends { maxAge?: number; expires?: unknown }>(options: T, temp: boolean): T {
  if (!temp || options.maxAge === 0) return options;
  const rest = { ...options };
  delete rest.maxAge;
  delete rest.expires;
  return rest;
}
