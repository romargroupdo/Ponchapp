import "server-only";
import { createClient } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env";
import type { Database } from "./database.types";

/**
 * Cliente con la llave secreta (service role): IGNORA RLS.
 * Úsalo solo en el servidor y solo después de verificar permisos explícitamente
 * (p. ej. rutas del kiosco con token de dispositivo, o crear usuarios de Auth).
 */
export function createAdminClient() {
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!secret) throw new Error("Falta SUPABASE_SECRET_KEY");
  return createClient<Database>(publicEnv.supabaseUrl, secret, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
