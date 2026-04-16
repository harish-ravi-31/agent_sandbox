#!/usr/bin/env bash
PORT="${CLAUDE_SANDBOX_PORT:-9876}"
DATA="$(cat)"
HEALTH="$(curl -sS --max-time 1 "http://127.0.0.1:$PORT/health" 2>/dev/null || true)"
if [ -z "$HEALTH" ]; then
  printf '● sandbox: offline'
  exit 0
fi
CONFIG="$(curl -sS --max-time 1 "http://127.0.0.1:$PORT/config" 2>/dev/null || true)"
SESSIONS="$(curl -sS --max-time 1 "http://127.0.0.1:$PORT/sessions" 2>/dev/null || true)"
MODE="$(printf '%s' "$CONFIG" | node -e 'let s=""; process.stdin.on("data",d=>s+=d); process.stdin.on("end",()=>{try{console.log(JSON.parse(s).mode)}catch{console.log("?")}})')"
COUNT="$(printf '%s' "$SESSIONS" | node -e 'let s=""; process.stdin.on("data",d=>s+=d); process.stdin.on("end",()=>{try{console.log(JSON.parse(s).sessions.length)}catch{console.log(0)}})')"
printf '● sandbox · %s · %s sessions' "$MODE" "$COUNT"
