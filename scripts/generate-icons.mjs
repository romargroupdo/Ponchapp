// Genera los íconos PNG de la PWA a partir de app/icon.svg (se ejecuta a mano y los PNG se
// versionan): node scripts/generate-icons.mjs
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const svg = readFileSync(join(root, "app", "icon.svg"));
const out = join(root, "public", "icons");
mkdirSync(out, { recursive: true });

const NAVY = { r: 0x1b, g: 0x24, b: 0x40, alpha: 1 };

async function plain(size, name) {
  await sharp(svg, { density: 512 }).resize(size, size).png().toFile(join(out, name));
}

// "maskable": el sistema recorta el ícono en círculo o gota, así que el ícono va al 80 %
// sobre fondo azul marino para que nunca se corte.
async function maskable(size, name) {
  const inner = Math.round(size * 0.8);
  const logo = await sharp(svg, { density: 512 }).resize(inner, inner).png().toBuffer();
  await sharp({ create: { width: size, height: size, channels: 4, background: NAVY } })
    .composite([{ input: logo, gravity: "center" }])
    .png()
    .toFile(join(out, name));
}

await plain(192, "icon-192.png");
await plain(512, "icon-512.png");
await maskable(512, "icon-maskable-512.png");
await maskable(180, "apple-touch-icon.png");
console.log("[icons] íconos generados en public/icons");
