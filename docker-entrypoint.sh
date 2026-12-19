#!/bin/sh
set -e
cd /app/server
# Apply database migrations on start (idempotent)
npx prisma migrate deploy
# Optional demo data (only runs when the database has no users)
if [ "$SEED_DEMO" = "true" ]; then npx tsx prisma/seed.ts; fi
exec node dist/index.js
