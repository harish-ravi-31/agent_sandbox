#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

# Start the server in the background with a unique temp home.
export HOME_TMP="$(mktemp -d)"
export CLAUDE_SANDBOX_PORT=19876

node -e "
import('./src/server.js').then(({createServer}) => {
  const s = createServer({ home: process.env.HOME_TMP });
  s.listen(Number(process.env.CLAUDE_SANDBOX_PORT)).then(() => {
    console.log('ready');
  });
});
" &
SERVER_PID=$!
trap 'kill $SERVER_PID 2>/dev/null || true' EXIT

sleep 0.5

# session-start
echo '{"sessionId":"t1","cwd":"/tmp","pid":1}' | hooks/session-start.sh 2>/dev/null

# pre-tool-use — allow
echo '{"sessionId":"t1","tool":"Bash","input":{"command":"ls /tmp"}}' | hooks/pre-tool-use.sh
echo "allow path ok"

# pre-tool-use — deny
if echo '{"sessionId":"t1","tool":"Bash","input":{"command":"sudo rm"}}' | hooks/pre-tool-use.sh 2>/dev/null; then
  echo "FAIL: sudo should have been denied" >&2
  exit 1
fi
echo "deny path ok"

# session-end
echo '{"sessionId":"t1"}' | hooks/session-end.sh
echo "session-end ok"
