#!/bin/bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT"

if ! docker ps --format '{{.Names}}' | grep -qx 'cover-postgres-1'; then
  echo "cover-postgres-1 neběží. Databáze dbfx musí být dostupná (port 5433)." >&2
  exit 1
fi

if [[ ! -d web/node_modules ]]; then
  (cd web && npm ci)
fi

echo "Startuji Mac Vision OCR na :3031"
python3 "$ROOT/vision/server.py" &
VISION_PID=$!
trap 'kill "$VISION_PID" 2>/dev/null || true' EXIT

echo "Startuji Next.js (build + start) v Dockeru na :3030"
docker compose up --build
