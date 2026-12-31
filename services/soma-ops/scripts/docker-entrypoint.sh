#!/bin/sh
set -eu

node dist/scripts/migrate.js
node dist/scripts/backfill-phone-identity.js
node dist/scripts/seed.js
node dist/scripts/seed-credit-catalog.js
exec node dist/src/server.js
