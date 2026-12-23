/* PonchApp · Service Worker del kiosco
 *
 * Objetivo: que el kiosco siga abriendo y reconociendo rostros sin internet.
 * - Modelos de IA, archivos estáticos de Next (con hash) e íconos: caché primero (no cambian).
 * - La página /kiosco: red primero; si no hay conexión, la última copia guardada.
 * - Todo lo demás (APIs, panel, login): siempre a la red. Nunca se guardan datos del panel.
 * Los ponches sin conexión NO pasan por aquí: los guarda el kiosco en IndexedDB y los
 * sincroniza él mismo al volver la conexión.
 */
const VERSION = "v2"; // v2: logo nuevo
const STATIC_CACHE = `ponchapp-static-${VERSION}`;
const PAGE_CACHE = `ponchapp-kiosk-${VERSION}`;
const MODELS = ["blazeface", "facemesh", "iris", "faceres", "antispoof", "liveness"].flatMap((m) => [`/models/${m}.json`, `/models/${m}.bin`]);
const PRECACHE = [...MODELS, "/icons/icon-192.png", "/icons/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(STATIC_CACHE);
      // Uno por uno: si falta un archivo, los demás igual quedan guardados
      await Promise.all(PRECACHE.map((url) => cache.add(url).catch(() => undefined)));
      const pages = await caches.open(PAGE_CACHE);
      await pages.add("/kiosco").catch(() => undefined);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keep = new Set([STATIC_CACHE, PAGE_CACHE]);
      for (const key of await caches.keys()) {
        if (key.startsWith("ponchapp-") && !keep.has(key)) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

function isStatic(url) {
  return (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/models/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname.startsWith("/sounds/") ||
    url.pathname === "/icon.svg" ||
    url.pathname === "/kiosco/manifest.webmanifest"
  );
}

async function cacheFirst(request) {
  const cache = await caches.open(STATIC_CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok && res.type === "basic") await cache.put(request, res.clone());
  return res;
}

async function kioskPage(request) {
  const cache = await caches.open(PAGE_CACHE);
  try {
    const res = await fetch(request);
    // Solo se guarda la página completa del kiosco ya vinculado (no redirecciones ni errores)
    if (res.ok && res.type === "basic" && !res.redirected) await cache.put("/kiosco", res.clone());
    return res;
  } catch {
    const hit = await cache.match("/kiosco");
    if (hit) return hit;
    return new Response(
      "<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width'><title>Sin conexión</title>" +
        "<body style='background:#1B2440;color:#fff;font-family:system-ui;display:grid;place-items:center;min-height:100vh;margin:0;text-align:center'>" +
        "<div><h1>Sin conexión</h1><p>Conecta el kiosco a internet una vez para poder usarlo sin conexión.</p></div>",
      { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } },
    );
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    if (url.pathname === "/kiosco") event.respondWith(kioskPage(request));
    return; // el panel siempre va a la red
  }
  if (isStatic(url)) event.respondWith(cacheFirst(request));
});
