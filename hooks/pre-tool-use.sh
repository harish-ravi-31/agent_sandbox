#!/usr/bin/env bash
set -euo pipefail
PORT="${CLAUDE_SANDBOX_PORT:-9876}"
PAYLOAD="$(cat)"
RESPONSE="$(curl -sS --connect-timeout 3 --max-time 130 -X POST \
  -H 'content-type: application/json' \
  --data "$PAYLOAD" \
  "http://127.0.0.1:$PORT/check" || true)"

if [ -z "$RESPONSE" ]; then
  echo '{"decision":"block","reason":"sandbox server unreachable — fail-safe deny"}' >&2
  exit 2
fi

DECISION="$(printf '%s' "$RESPONSE" | node -e 'let s=""; process.stdin.on("data",d=>s+=d); process.stdin.on("end",()=>{try{console.log(JSON.parse(s).decision)}catch{console.log("deny")}})')"

if [ "$DECISION" = "deny" ]; then
  REASON="$(printf '%s' "$RESPONSE" | node -e 'let s=""; process.stdin.on("data",d=>s+=d); process.stdin.on("end",()=>{try{console.log(JSON.parse(s).reason)}catch{console.log("")}})')"
  echo "blocked by sandbox: $REASON" >&2
  exit 2
fi

exit 0
