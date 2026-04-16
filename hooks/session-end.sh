#!/usr/bin/env bash
set -euo pipefail
PORT="${CLAUDE_SANDBOX_PORT:-9876}"
curl -sS --max-time 1 -X POST \
  -H 'content-type: application/json' \
  --data "$(cat)" \
  "http://127.0.0.1:$PORT/sessions/deregister" >/dev/null || true
exit 0
