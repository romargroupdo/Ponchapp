import type { NextConfig } from "next";

// La app es 100 % autenticada y dinámica (sesión por cookies), así que no
// usamos Cache Components: cada página se renderiza por solicitud.
const nextConfig: NextConfig = {
  turbopack: {
    // Human trae una versión para Node (requiere @tensorflow/tfjs-node). La app
    // solo lo usa en el navegador, así que siempre resolvemos la versión ESM web.
    resolveAlias: {
      "@vladmandic/human": "./node_modules/@vladmandic/human/dist/human.esm.js",
    },
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  experimental: {
    serverActions: { bodySizeLimit: "4mb" },
  },
};

export default nextConfig;
