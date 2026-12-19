#!/bin/sh
# Starts the game server and Caddy in one container; if either exits, the container exits
# so the host restarts it.
set -e
# Render tells us our public URL; use it for CORS unless CLIENT_ORIGIN is set.
export CLIENT_ORIGIN="${CLIENT_ORIGIN:-${RENDER_EXTERNAL_URL:-http://localhost:${PORT:-10000}}}"
cd /app/apps/server
# Call the binaries directly (no pnpm wrapper process): free hosts have ~512 MB RAM.
./node_modules/.bin/prisma migrate deploy
env -u PORT ./node_modules/.bin/tsx src/index.ts &
server=$!
caddy run --config /etc/caddy/Caddyfile --adapter caddyfile &
proxy=$!
# Exit as soon as one of them stops.
while kill -0 "$server" 2>/dev/null && kill -0 "$proxy" 2>/dev/null; do sleep 5; done
kill "$server" "$proxy" 2>/dev/null || true
exit 1
