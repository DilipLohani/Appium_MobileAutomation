#!/usr/bin/env bash
# Build controlled drift/bug variants of the original APK.
#   apps/General-Store.apk --apktool d--> apply drift/mutations/<variant>.json --apktool b--> zipalign --> apksigner
# Output: builds/general-store-<variant>.apk   (gitignored; only the mutation specs are committed)
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC_APK="$ROOT/apps/General-Store.apk"
WORK="$ROOT/.apktool-work"
OUT="$ROOT/builds"
KEYSTORE="$OUT/debug.keystore"
VARIANTS=("${@:-v2-drift v3-bug}")
read -r -a VARIANTS <<< "${VARIANTS[*]}"

command -v apktool >/dev/null || { echo "apktool not found. Install it: brew install apktool" >&2; exit 1; }
SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$HOME/Library/Android/sdk}}"
BT_DIR="$(ls -d "$SDK"/build-tools/* 2>/dev/null | sort -V | tail -1 || true)"
[[ -x "$BT_DIR/zipalign" && -x "$BT_DIR/apksigner" ]] || { echo "Android build-tools not found under $SDK/build-tools (set ANDROID_HOME)" >&2; exit 1; }

mkdir -p "$OUT" "$WORK"
if [[ ! -f "$KEYSTORE" ]]; then
  keytool -genkeypair -keystore "$KEYSTORE" -storepass android -keypass android -alias drift \
    -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=drift-builds" >/dev/null 2>&1
fi

for variant in "${VARIANTS[@]}"; do
  spec="$ROOT/drift/mutations/$variant.json"
  [[ -f "$spec" ]] || { echo "No mutation spec: $spec" >&2; exit 1; }
  dir="$WORK/$variant"
  echo "▶ $variant"
  rm -rf "$dir"
  apktool d -f -q -o "$dir" "$SRC_APK"
  (cd "$ROOT" && npx tsx drift/apply.ts "$dir" "$spec")
  apktool b -q -o "$WORK/$variant-unsigned.apk" "$dir"
  "$BT_DIR/zipalign" -f -p 4 "$WORK/$variant-unsigned.apk" "$WORK/$variant-aligned.apk"
  "$BT_DIR/apksigner" sign --ks "$KEYSTORE" --ks-pass pass:android --key-pass pass:android \
    --out "$OUT/general-store-$variant.apk" "$WORK/$variant-aligned.apk"
  rm -f "$WORK/$variant-unsigned.apk" "$WORK/$variant-aligned.apk" "$OUT/general-store-$variant.apk.idsig"
  echo "  → builds/general-store-$variant.apk"
done
