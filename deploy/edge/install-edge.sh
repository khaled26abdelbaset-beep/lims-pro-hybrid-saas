#!/usr/bin/env bash
set -euo pipefail
echo "=== LIMS Pro Hybrid Edge Node One-Click Installer ==="
docker compose -f "$(dirname "$0")/docker-compose.yml" up -d
echo "✅ Local Edge PostgreSQL, Redis, and MinIO are running."
echo "Next: run 'pnpm db:push && pnpm db:seed' then 'pnpm dev' to launch API + Web + Bridge."
