import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { isTempSession, sessionCookieOptions } from "@/lib/supabase/remember";

/** Rutas que no requieren sesión de usuario. El kiosco usa su propio token de dispositivo. */
// /volante: enlace firmado de un volante compartido (vence en 72 h)
const PUBLIC_PREFIXES = ["/login", "/recuperar", "/auth", "/kiosco", "/api/kiosk", "/volante"];

/**
 * Proxy (antes "middleware"): refresca la sesión de Supabase en cada solicitud
 * y hace una verificación optimista de login. La autorización real ocurre en
 * el servidor (lib/auth) y en la base de datos (RLS).
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (toSet) => {
          toSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          const temp = isTempSession(request.cookies.getAll());
          toSet.forEach(({ name, value, options }) => response.cookies.set(name, value, sessionCookieOptions(options, temp)));
        },
      },
    },
  );

  // Valida el JWT (firma y expiración) sin ir al servidor de Auth cuando es posible.
  const { data } = await supabase.auth.getClaims();
  const isLoggedIn = Boolean(data?.claims?.sub);
  const { pathname } = request.nextUrl;
  const isPublic = PUBLIC_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  if (!isLoggedIn && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = pathname === "/" ? "" : `?next=${encodeURIComponent(pathname)}`;
    return NextResponse.redirect(url);
  }

  if (isLoggedIn && pathname === "/login") {
    // El JWT tiene firma válida pero el servidor ya no reconoce la sesión (revocada o
    // usuario borrado): limpiar las cookies aquí. Sin esto, /login → / → /login sería un bucle.
    if (request.nextUrl.searchParams.has("expirada")) {
      await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
      return response;
    }
    const url = request.nextUrl.clone();
    url.pathname = "/";
    url.search = "";
    return NextResponse.redirect(url);
  }

  return response;
}

export const config = {
  matcher: [
    // Todo excepto estáticos, imágenes, modelos de IA, sonidos y archivos PWA
    "/((?!_next/static|_next/image|models/|sounds/|icons/|icon.svg|manifest.webmanifest|sw.js|.*\\.(?:png|jpg|jpeg|svg|webp|ico|mp3|bin|json)$).*)",
  ],
};
