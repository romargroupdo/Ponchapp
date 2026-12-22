/**
 * Manifiesto de la PWA del kiosco: al instalarla en la tableta abre directo en /kiosco,
 * a pantalla completa y en horizontal.
 */
export function GET() {
  return Response.json(
    {
      id: "/kiosco",
      name: "PonchApp Kiosco",
      short_name: "Kiosco",
      description: "Kiosco de ponche con reconocimiento facial.",
      lang: "es-DO",
      start_url: "/kiosco",
      scope: "/kiosco",
      display: "fullscreen",
      orientation: "any",
      background_color: "#1B2440",
      theme_color: "#1B2440",
      icons: [
        { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
        { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
        { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    },
    { headers: { "Content-Type": "application/manifest+json", "Cache-Control": "public, max-age=3600" } },
  );
}
