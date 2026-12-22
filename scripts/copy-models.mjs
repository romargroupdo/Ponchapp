// Copia los modelos de @vladmandic/human a /public/models para servirlos
// desde el propio dominio (necesario para el modo offline del kiosco).
import { cpSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "node_modules", "@vladmandic", "human", "models");
const dest = join(root, "public", "models");
const MODELS = ["blazeface", "facemesh", "iris", "faceres", "antispoof", "liveness"];

if (!existsSync(src)) {
  console.warn("[models] @vladmandic/human no está instalado; se omite la copia.");
  process.exit(0);
}
mkdirSync(dest, { recursive: true });
for (const m of MODELS) {
  for (const ext of ["json", "bin"]) {
    cpSync(join(src, `${m}.${ext}`), join(dest, `${m}.${ext}`));
  }
}
console.log(`[models] ${MODELS.length} modelos copiados a public/models`);
