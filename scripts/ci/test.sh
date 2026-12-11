#!/usr/bin/env bash
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SERVICE="${1:-}"

case "$SERVICE" in
  backend)
    cd "$APP_DIR"
    echo "Testing backend (Jest)"
    docker build --target build -t booking-backend-test:ci ./backend
    docker run --rm booking-backend-test:ci npm test -- --runInBand
    ;;

  frontend)
    cd "$APP_DIR"
    : "${PUBLIC_BASE_URL:?PUBLIC_BASE_URL is required to test the frontend}"
    echo "Testing frontend (production compile)"
    docker build --target build \
      --build-arg "NEXT_PUBLIC_API_URL=$PUBLIC_BASE_URL/api" \
      --build-arg "NEXT_PUBLIC_SOCKET_URL=$PUBLIC_BASE_URL" \
      --build-arg "NEXT_PUBLIC_SITE_URL=$PUBLIC_BASE_URL" \
      --build-arg "NEXT_PUBLIC_GOOGLE_CLIENT_ID=${NEXT_PUBLIC_GOOGLE_CLIENT_ID:-}" \
      -t booking-frontend-test:ci \
      ./frontend
    ;;

  *)
    echo "Usage: $0 backend|frontend" >&2
    exit 1
    ;;
esac
