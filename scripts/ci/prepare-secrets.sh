#!/usr/bin/env bash
set -euo pipefail

SERVICE="${1:-backend}"
umask 077

SECRETS_DIR="${BOOKING_SECRETS_DIR:-/srv/booking/secrets}"

case "$SERVICE" in
  backend)
    : "${BACKEND_ENV_FILE:?BACKEND_ENV_FILE is required (Jenkins credential booking-backend-env)}"
    : "${GOOGLE_SA_FILE:?GOOGLE_SA_FILE is required (Jenkins credential booking-google-service-account)}"

    install -d -m 700 "$SECRETS_DIR" "$SECRETS_DIR/application"
    chmod 700 "$SECRETS_DIR" "$SECRETS_DIR/application"

    install -m 600 "$BACKEND_ENV_FILE" "$SECRETS_DIR/application/app.env"
    install -m 600 "$GOOGLE_SA_FILE" "$SECRETS_DIR/application/google-service-account.json"
    if [ -n "${CORS_ORIGINS:-}" ]; then
      printf '%s' "$CORS_ORIGINS" > "$SECRETS_DIR/application/cors_origins"
      chmod 600 "$SECRETS_DIR/application/cors_origins"
      echo "Wrote $SECRETS_DIR/application/cors_origins"
    elif [ -s "$SECRETS_DIR/application/cors_origins" ]; then
      chmod 600 "$SECRETS_DIR/application/cors_origins"
      echo "Using existing $SECRETS_DIR/application/cors_origins"
    else
      echo "ERROR: CORS_ORIGINS is empty and $SECRETS_DIR/application/cors_origins does not exist" >&2
      exit 1
    fi
    echo "Wrote $SECRETS_DIR/application/app.env"
    echo "Wrote $SECRETS_DIR/application/google-service-account.json"
    ;;
  frontend)
    echo "Frontend has no runtime secret files."
    ;;
  *)
    echo "Usage: $0 backend|frontend" >&2
    exit 1
    ;;
esac

echo "Runtime secrets are ready under $SECRETS_DIR"
