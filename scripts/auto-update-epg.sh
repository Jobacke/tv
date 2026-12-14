#!/bin/zsh
set -euo pipefail

export PATH="/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"
REPO_DIR="/Users/johannes/Documents/TV-Programm"
cd "$REPO_DIR"

FORCE="${1:-}"
MAX_AGE_SECONDS=$((12 * 3600))

if [[ "$FORCE" != "--force" && -f "data/meta.json" ]]; then
  LAST_MOD=$(stat -f %m "data/meta.json")
  NOW=$(date +%s)
  AGE=$((NOW - LAST_MOD))
  if (( AGE < MAX_AGE_SECONDS )); then
    echo "[$(date '+%Y-%m-%d %H:%M:%S')] EPG-Daten sind aktuell (${AGE}s alt) – überspringe."
    exit 0
  fi
fi

echo "[$(date '+%Y-%m-%d %H:%M:%S')] Starte automatisches EPG-Update..."
git pull --rebase --autostash origin main || true

/usr/local/bin/node scripts/fetch-epg.mjs

git add -A data/
if ! git diff --staged --quiet; then
  TODAY=$(date '+%Y-%m-%d')
  git commit -m "data: Automatisches EPG-Update ($TODAY)"
  git push origin main
  echo "[$(date '+%Y-%m-%d %H:%M:%S')] EPG-Update erfolgreich gepusht."
else
  echo "[$(date '+%Y-%m-%d %H:%M:%S')] Keine Änderungen in data/."
fi
