#!/bin/bash
set -e
cd "$(dirname "$0")"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null 2>&1 && [ -s "$HOME/.nvm/nvm.sh" ]; then
  . "$HOME/.nvm/nvm.sh"
fi
if ! command -v node >/dev/null 2>&1; then
  echo "ჯერ დააყენე Node.js 24 LTS საიტიდან https://nodejs.org და ისევ გახსენი ეს ფაილი."
  open "https://nodejs.org/en/download"
  read -r -p "დასახურად დააჭირე Enter-ს. " _
  exit 1
fi
exec node scripts/mac-preview/start.mjs "$@"
