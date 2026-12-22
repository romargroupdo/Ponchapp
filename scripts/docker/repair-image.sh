#!/usr/bin/env bash
# Repara una imagen de Docker que falla con "exec /bin/sh: exec format error"
# porque Docker Desktop (almacén containerd) extrae mal sus capas con hardlinks.
# Aplana todas las capas en una sola dentro de un contenedor Linux y reimporta
# la imagen con el MISMO nombre y su configuración original.
#
# Uso (Git Bash):  bash scripts/docker/repair-image.sh public.ecr.aws/supabase/gotrue:v2.197.0
set -euo pipefail
IMG="$1"
HERE="$(cd "$(dirname "$0")" && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
echo "→ Descargando $IMG"
docker pull -q "$IMG" >/dev/null
echo "→ Exportando capas"
docker save "$IMG" -o "$WORK/img.tar"
mkdir -p "$WORK/img" && tar -xf "$WORK/img.tar" -C "$WORK/img" && rm "$WORK/img.tar"
cp "$HERE/flatten-layers.sh" "$WORK/"
echo "→ Aplanando capas"
WIN_WORK="$(cygpath -m "$WORK" 2>/dev/null || echo "$WORK")"
MSYS_NO_PATHCONV=1 docker run --rm -v "$WIN_WORK:/out" alpine:3 sh /out/flatten-layers.sh /out/img /out/flat.tar
echo "→ Reimportando"
docker image rm -f "$IMG" >/dev/null
node "$HERE/import-flat.mjs" "$WORK/img" "$WORK/flat.tar" "$IMG"
MSYS_NO_PATHCONV=1 docker run --rm --entrypoint /bin/sh "$IMG" -c 'echo "✓ $0 reparada"' "$IMG"
