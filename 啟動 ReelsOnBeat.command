#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$HOME/.bun/bin:$PATH"
export NEXT_TELEMETRY_DISABLED=1
url='http://127.0.0.1:3210/zh-tw'
if curl -fsS "$url" 2>/dev/null | grep -q 'ReelsOnBeat'; then
  open "$url"
  exit 0
fi
if [[ ! -x node_modules/.bin/next ]]; then
  npm exec --yes --package=bun@1.5.0 -- bun install --frozen-lockfile
fi
( for i in {1..60}; do
  if curl -fsS "$url" >/dev/null 2>&1; then open "$url"; break; fi
  sleep 1
done ) &
exec npm run dev
