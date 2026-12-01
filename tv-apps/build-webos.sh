#!/bin/sh
# Builds the LG webOS TV app (.ipk) from this checkout, as the release workflow does (.github/workflows/tv-apps.yml):
# tv-apps/start.html as the app, its appinfo.json with the given version, the icons from web/y/icon-512.png.
#   tv-apps/build-webos.sh [version]          -> TubeHaus-webOS-<version>.ipk in the current folder
# Needs the webOS CLI (npm i -g @webos-tools/cli) and ImageMagick (convert/magick) or macOS sips for the icons.
set -e
out="$(pwd)"
cd "$(dirname "$0")/.."
v="${1:-2.2.1}"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/app" "$tmp/out"
cp tv-apps/start.html "$tmp/app/index.html"
sed "s/\"version\": \"[^\"]*\"/\"version\": \"$v\"/" tv-apps/webos/appinfo.json > "$tmp/app/appinfo.json"
icon() {
  if command -v magick >/dev/null; then magick web/y/icon-512.png -resize "$1x$1" "$2"
  elif command -v convert >/dev/null; then convert web/y/icon-512.png -resize "$1x$1" "$2"
  elif command -v sips >/dev/null; then sips -z "$1" "$1" web/y/icon-512.png --out "$2" >/dev/null
  else echo "need ImageMagick or sips for the icons" >&2; exit 1; fi
}
icon 80 "$tmp/app/icon.png"
icon 130 "$tmp/app/largeIcon.png"
ares-package "$tmp/app" -o "$tmp/out" --no-minify >/dev/null
mv "$tmp"/out/*.ipk "$out/TubeHaus-webOS-$v.ipk"
echo "$out/TubeHaus-webOS-$v.ipk"
