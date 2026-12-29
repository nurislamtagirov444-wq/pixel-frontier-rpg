#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ANDROID_DIR="$ROOT_DIR/android"
BUILD_DIR="$ANDROID_DIR/build"
OUT_APK="$ROOT_DIR/pixel-frontier-rpg.apk"

ANDROID_HOME="${ANDROID_HOME:-/opt/android-sdk}"
BUILD_TOOLS="${ANDROID_BUILD_TOOLS:-$(ls -d "$ANDROID_HOME"/build-tools/* 2>/dev/null | sort -V | tail -n 1)}"
PLATFORM_JAR="${ANDROID_PLATFORM_JAR:-$(ls "$ANDROID_HOME"/platforms/android-*/android.jar 2>/dev/null | sort -V | tail -n 1)}"

if [ -z "$BUILD_TOOLS" ] || [ ! -f "$PLATFORM_JAR" ]; then
  echo "ERROR: Android SDK (build-tools & platforms/android-*/android.jar) not found under $ANDROID_HOME" >&2
  exit 1
fi

echo "==> Building web bundle..."
cd "$ROOT_DIR"
npm run build

echo "==> Preparing Android assets and launcher icons..."
rm -rf "$BUILD_DIR" "$ANDROID_DIR/assets" "$ANDROID_DIR/res"
mkdir -p "$BUILD_DIR/gen" "$BUILD_DIR/classes" "$BUILD_DIR/dex" "$ANDROID_DIR/assets/www"
cp -r "$ROOT_DIR/dist/." "$ANDROID_DIR/assets/www/"

python3 - "$ROOT_DIR/public/assets/characters.png" "$ANDROID_DIR/res" << 'PY'
import os, sys
from PIL import Image, ImageDraw

chars_path, res_dir = sys.argv[1], sys.argv[2]
sheet = Image.open(chars_path).convert("RGBA")
hero = sheet.crop((0, 0, 16, 16))

sizes = {
    "mipmap-mdpi": 48,
    "mipmap-hdpi": 72,
    "mipmap-xhdpi": 96,
    "mipmap-xxhdpi": 144,
    "mipmap-xxxhdpi": 192,
}

for folder, size in sizes.items():
    out_dir = os.path.join(res_dir, folder)
    os.makedirs(out_dir, exist_ok=True)
    bg = Image.new("RGBA", (size, size), (27, 23, 38, 255))
    draw = ImageDraw.Draw(bg)
    border = max(2, size // 16)
    draw.rounded_rectangle(
        [border, border, size - border - 1, size - border - 1],
        radius=max(6, size // 6),
        fill=(43, 34, 64, 255),
        outline=(234, 179, 8, 255),
        width=max(2, size // 24),
    )
    pad = size // 7
    hero_sz = size - pad * 2
    hero_scaled = hero.resize((hero_sz, hero_sz), Image.NEAREST)
    bg.alpha_composite(hero_scaled, (pad, pad))
    bg.save(os.path.join(out_dir, "ic_launcher.png"))
print("Generated mipmap launcher icons")
PY

echo "==> Compiling Android resources (aapt2)..."
"$BUILD_TOOLS/aapt2" compile --dir "$ANDROID_DIR/res" -o "$BUILD_DIR/res.zip"
"$BUILD_TOOLS/aapt2" link \
  -o "$BUILD_DIR/unsigned.apk" \
  -I "$PLATFORM_JAR" \
  --manifest "$ANDROID_DIR/AndroidManifest.xml" \
  -A "$ANDROID_DIR/assets" \
  --java "$BUILD_DIR/gen" \
  --min-sdk-version 24 \
  --target-sdk-version 34 \
  "$BUILD_DIR/res.zip"

echo "==> Compiling Java -> DEX..."
javac --release 8 \
  -classpath "$PLATFORM_JAR" \
  -d "$BUILD_DIR/classes" \
  "$ANDROID_DIR/src/com/pixelfrontier/rpg/MainActivity.java" \
  "$BUILD_DIR/gen/com/pixelfrontier/rpg/R.java"

CLASS_FILES=()
while IFS= read -r -d '' file; do
  CLASS_FILES+=("$file")
done < <(find "$BUILD_DIR/classes" -name '*.class' -print0)

"$BUILD_TOOLS/d8" \
  --min-api 24 \
  --lib "$PLATFORM_JAR" \
  --output "$BUILD_DIR/dex" \
  "${CLASS_FILES[@]}"

echo "==> Packaging classes.dex into APK..."
python3 - "$BUILD_DIR/unsigned.apk" "$BUILD_DIR/dex/classes.dex" << 'PY'
import sys, zipfile
apk_path, dex_path = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(apk_path, "a", compression=zipfile.ZIP_DEFLATED) as zf:
    zf.write(dex_path, "classes.dex")
PY

echo "==> Aligning & signing APK..."
"$BUILD_TOOLS/zipalign" -f -p 4 "$BUILD_DIR/unsigned.apk" "$BUILD_DIR/aligned.apk"

KEYSTORE="$BUILD_DIR/release-debug.keystore"
if [ ! -f "$KEYSTORE" ]; then
  keytool -genkeypair -v \
    -keystore "$KEYSTORE" \
    -storepass android123 \
    -alias pixelfrontier \
    -keypass android123 \
    -keyalg RSA \
    -keysize 2048 \
    -validity 10000 \
    -dname "CN=Pixel Frontier RPG, OU=GameDev, O=PixelFrontier, L=World, ST=NA, C=US" \
    >/dev/null 2>&1
fi

"$BUILD_TOOLS/apksigner" sign \
  --ks "$KEYSTORE" \
  --ks-key-alias pixelfrontier \
  --ks-pass pass:android123 \
  --key-pass pass:android123 \
  --v1-signing-enabled true \
  --v2-signing-enabled true \
  --v3-signing-enabled true \
  --out "$OUT_APK" \
  "$BUILD_DIR/aligned.apk"

echo "==> Verifying APK signature..."
"$BUILD_TOOLS/apksigner" verify --verbose "$OUT_APK"
ls -lh "$OUT_APK"
echo "APK_BUILD_SUCCESS: $OUT_APK"
