#!/bin/sh
# Uso: flatten.sh <dir-con-image-save-extraido> <salida.tar>
# Aplica las capas en orden (respetando whiteouts) y empaqueta el rootfs.
set -e
SRC="$1"; OUT="$2"
apk add --no-cache jq tar >/dev/null
ROOT=/rootfs; rm -rf $ROOT; mkdir -p $ROOT
IDX=$(jq -r '.manifests[0].digest' $SRC/index.json | sed 's/sha256://')
MT=$(jq -r '.mediaType // empty' $SRC/blobs/sha256/$IDX)
# Si es una lista de manifiestos, elegir linux/amd64
if jq -e '.manifests' $SRC/blobs/sha256/$IDX >/dev/null 2>&1; then
  MAN=$(jq -r '.manifests[] | select(.platform.architecture=="amd64" and .platform.os=="linux") | .digest' $SRC/blobs/sha256/$IDX | head -1 | sed 's/sha256://')
else MAN=$IDX; fi
for L in $(jq -r '.layers[].digest' $SRC/blobs/sha256/$MAN | sed 's/sha256://'); do
  # whiteouts
  for wh in $(tar -tzf $SRC/blobs/sha256/$L | grep '\.wh\.' || true); do
    d=$(dirname "$wh"); b=$(basename "$wh")
    if [ "$b" = ".wh..wh..opq" ]; then rm -rf "$ROOT/$d"/* "$ROOT/$d"/.[!.]* 2>/dev/null || true
    else rm -rf "$ROOT/$d/${b#.wh.}"; fi
  done
  tar -xzpf $SRC/blobs/sha256/$L -C $ROOT --exclude='*.wh.*' --numeric-owner
done
jq -r '.config.digest' $SRC/blobs/sha256/$MAN | sed 's/sha256://' > $(dirname $OUT)/config-digest
ls -la $ROOT/bin/busybox 2>/dev/null || true
tar -cf $OUT -C $ROOT --numeric-owner .
