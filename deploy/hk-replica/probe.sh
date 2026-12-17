#!/bin/bash
set -euo pipefail
base=$(realpath "$1")
cd "$base/app"
export DATA_PATH="$base/data/store.json" CONTENT_DATA_PATH="$base/data/content-store.json"
export HOST=127.0.0.1 PORT=4173 COOKIE_SECURE=1
for name in NEWS_REFRESH TIMELINE_REFRESH COMPANY_REFRESH LANDSCAPE_REFRESH DIRECTIONS_REFRESH APPLICATIONS_REFRESH COMMUNITY_EDITORIAL_JOBS; do
  export "${name}_ENABLED=0"
done
if [[ ${2:-} == serve ]]; then
  exec /opt/mijie-runtime/bin/node server.mjs --production
fi
/opt/mijie-runtime/bin/node server.mjs --production >/dev/null 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true; wait "$pid" || true' EXIT
for i in {1..30}; do
  kill -0 "$pid"
  if curl -fs --max-time 3 http://127.0.0.1:4173/api/health | grep -q '"ok":true'; then
    curl -fsS --max-time 8 http://127.0.0.1:4173/ -o /dev/null
    exit 0
  fi
  sleep 1
done
exit 1
