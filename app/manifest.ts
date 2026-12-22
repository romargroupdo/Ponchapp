import type { MetadataRoute } from "next";

/** PWA del panel (administradores y supervisores). El kiosco tiene su propio manifiesto. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "PonchApp",
    short_name: "PonchApp",
    description: "Asistencia con reconocimiento facial y nómina por horas y productividad.",
    lang: "es-DO",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#1B2440",
    theme_color: "#1B2440",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [{ name: "Modo kiosco", short_name: "Kiosco", url: "/kiosco", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] }],
  };
}
