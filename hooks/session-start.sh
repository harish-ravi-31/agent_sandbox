#!/usr/bin/env bash
set -euo pipefail
PORT="${CLAUDE_SANDBOX_PORT:-9876}"
PAYLOAD="$(cat)"
if curl -sS --max-time 2 -X POST \
   -H 'content-type: application/json' \
   --data "$PAYLOAD" \
   "http://127.0.0.1:$PORT/sessions/register" >/dev/null; then
  echo "● connected to claude-sandbox" >&2
else
  echo "⚠ claude-sandbox server unreachable — settings.json enforcement only" >&2
fi
exit 0
