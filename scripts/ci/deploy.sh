#!/usr/bin/env bash
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
: "${DOCKERHUB_USER:?DOCKERHUB_USER is required}"

VERSION="${VERSION:-build-${BUILD_NUMBER:-local}}"
BACKEND_REPO="${DOCKERHUB_BACKEND_REPO:-booking-backend}"
FRONTEND_REPO="${DOCKERHUB_FRONTEND_REPO:-booking-frontend}"
export BACKEND_IMAGE="$DOCKERHUB_USER/$BACKEND_REPO:$VERSION"
export FRONTEND_IMAGE="$DOCKERHUB_USER/$FRONTEND_REPO:$VERSION"

cd "$APP_DIR"

if ! docker volume inspect booking_uploads >/dev/null 2>&1; then
  docker volume create booking_uploads >/dev/null
  echo "Created external volume booking_uploads"
fi
if ! docker network inspect booking_net >/dev/null 2>&1; then
  docker network create booking_net >/dev/null
  echo "Created network booking_net"
fi

docker compose -f compose.yaml config --quiet

echo "Deploying backend/frontend at $VERSION"
docker compose -f compose.yaml pull backend frontend
docker compose -f compose.yaml up -d --wait --wait-timeout 300 backend frontend
docker compose -f compose.yaml ps
