#!/bin/sh
set -e
cd /app/server
# Apply database migrations on start (idempotent)
npx prisma migrate deploy
# Load the standards (PCI DSS requirement list) from shared/standards; unchanged files are skipped.
# Also turns old free-text policy requirements into links.
npx tsx prisma/load-standards.ts
# Optional demo data (only runs when the database has no users)
if [ "$SEED_DEMO" = "true" ]; then npx tsx prisma/seed.ts; fi
exec node dist/index.js
