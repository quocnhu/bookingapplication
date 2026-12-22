#!/usr/bin/env bash
# Seed production master data into the database using the deployed backend
# image (same Prisma schema/migrations as the running application).
# Triggered by the application Jenkins pipeline when SEED_DATA=true.
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
: "${DOCKERHUB_USER:?DOCKERHUB_USER is required}"
: "${SEED_ADMIN_PASSWORD:?SEED_ADMIN_PASSWORD is required (Jenkins credential booking-seed-admin-password)}"

VERSION="${VERSION:-build-${BUILD_NUMBER:-local}}"
BACKEND_REPO="${DOCKERHUB_BACKEND_REPO:-booking-backend}"
export BACKEND_IMAGE="$DOCKERHUB_USER/$BACKEND_REPO:$VERSION"
export SEED_ADMIN_EMAIL="${SEED_ADMIN_EMAIL:-admin@booking.local}"
export SEED_ADMIN_PASSWORD
export BACKEND_URL="${BACKEND_URL:-${PUBLIC_BASE_URL:-https://quocnhu.online}}"

cd "$APP_DIR"

if ! docker volume inspect booking_uploads >/dev/null 2>&1; then
  docker volume create booking_uploads >/dev/null
  echo "Created external volume booking_uploads"
fi
if ! docker network inspect booking_net >/dev/null 2>&1; then
  docker network create booking_net >/dev/null
  echo "Created network booking_net"
fi

echo "Seeding database with $BACKEND_IMAGE"
docker compose -f compose.yaml run --rm --no-deps \
  -e "SEED_ADMIN_EMAIL=$SEED_ADMIN_EMAIL" \
  -e "SEED_ADMIN_PASSWORD=$SEED_ADMIN_PASSWORD" \
  -e "BACKEND_URL=$BACKEND_URL" \
  backend \
  node -r dotenv/config -e \
  "const {execFileSync}=require('child_process');execFileSync('npx',['tsx','prisma/seed-infra.ts'],{stdio:'inherit'});"
