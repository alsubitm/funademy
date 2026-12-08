#!/usr/bin/env bash
# Builds the WOFF2 web fonts the site serves (src/app/fonts.ts) from the
# original OFL TTFs in src/fonts (kept for provenance; see sources.json).
# Needs: pip install fonttools brotli
# - Keeps Latin, Arabic (incl. presentation forms) and common symbols only.
# - Keeps every OpenType layout feature (Arabic shaping needs them).
# - Noto Sans Arabic: pinned to normal width and weights 400–900 (all the site uses).
set -euo pipefail
cd "$(dirname "$0")/../src/fonts"
UNI="U+0000-017F,U+0192,U+02C6-02DC,U+0300-036F,U+0600-06FF,U+0750-077F,U+0870-089F,U+08A0-08FF,U+2000-206F,U+20A0-20CF,U+2100-215F,U+2190-21FF,U+2200-22FF,U+2300-23FF,U+25A0-25FF,U+2600-27BF,U+FB50-FDFF,U+FE70-FEFF,U+FEFF,U+FFFD"
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
for f in *.ttf; do
  src="$f"
  if [ "$f" = "NotoSansArabic-Variable.ttf" ]; then
    fonttools varLib.instancer "$f" wdth=100 wght=400:900 -o "$tmp/$f" -q
    src="$tmp/$f"
  fi
  pyftsubset "$src" --unicodes="$UNI" --layout-features='*' --flavor=woff2 --output-file="${f%.ttf}.woff2"
done
