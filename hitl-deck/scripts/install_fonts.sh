#!/usr/bin/env bash
# install_fonts.sh — put IBM Plex Serif / Sans / Mono on this machine so the deck
# renders true-to-width in LibreOffice AND opens correctly in PowerPoint/Keynote.
# Idempotent: skips faces already present. macOS + Linux.
set -euo pipefail

FONTDIR="${HOME}/Library/Fonts"
[ -d "$FONTDIR" ] || FONTDIR="${HOME}/.local/share/fonts"
mkdir -p "$FONTDIR"

have() { ls "$FONTDIR" 2>/dev/null | grep -qi "$1"; }

if have "IBMPlexSerif" && have "IBMPlexSans" && have "IBMPlexMono"; then
  echo "IBM Plex already installed in $FONTDIR"; exit 0
fi

TMP="$(mktemp -d)"; cd "$TMP"
UA="Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 hitl-deck"
FAMS=(
  "IBM+Plex+Serif:ital,wght@0,400;0,500;0,600;1,400"
  "IBM+Plex+Sans:wght@300;400;500;600;700"
  "IBM+Plex+Mono:wght@400;500;600"
)
for fam in "${FAMS[@]}"; do
  curl -sA "$UA" "https://fonts.googleapis.com/css2?family=${fam}&display=swap" >> plex.css
done
grep -oE 'https://fonts.gstatic.com/[^)]+\.ttf' plex.css | sort -u | while read -r url; do
  curl -s -o "$(basename "$url")" "$url"
done

python3 - "$FONTDIR" <<'PY'
import sys, glob, shutil
from fontTools.ttLib import TTFont
dest = sys.argv[1]
for f in glob.glob("*.ttf"):
    try:
        name = TTFont(f)['name'].getDebugName(4).replace(' ', '')
        shutil.copy(f, f"{dest}/{name}.ttf")
    except Exception as e:
        print("skip", f, e)
PY
echo "Installed IBM Plex faces into $FONTDIR"
ls "$FONTDIR" | grep -i plex
