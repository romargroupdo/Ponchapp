import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { publicEnv } from "@/lib/env";
import { isTempSession, sessionCookieOptions } from "./remember";
import type { Database } from "./database.types";

/** Cliente con la sesión del usuario (respeta RLS). Para Server Components, acciones y route handlers. */
export async function createClient() {
  const cookieStore = await cookies();
  return createServerClient<Database>(publicEnv.supabaseUrl, publicEnv.supabaseKey, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (toSet) => {
        try {
          const temp = isTempSession(cookieStore.getAll());
          toSet.forEach(({ name, value, options }) => cookieStore.set(name, value, sessionCookieOptions(options, temp)));
        } catch {
          // Llamado desde un Server Component: el proxy se encarga de refrescar la sesión.
        }
      },
    },
  });
}
