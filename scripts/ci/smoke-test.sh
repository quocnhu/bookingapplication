#!/usr/bin/env bash
set -euo pipefail

TARGET="${1:-all}"

# Jenkins may only provide PUBLIC_BASE_URL for the frontend build. Derive the
# host from it when APP_DOMAIN is not set separately.
if [ -z "${APP_DOMAIN:-}" ]; then
  APP_DOMAIN="${PUBLIC_BASE_URL:-}"
  APP_DOMAIN="${APP_DOMAIN#*://}"
  APP_DOMAIN="${APP_DOMAIN%%/*}"
fi

: "${APP_DOMAIN:?APP_DOMAIN or PUBLIC_BASE_URL is required}"

NGINX_IP="$(getent hosts nginx | awk '{print $1; exit}')"
if [ -z "$NGINX_IP" ]; then
  echo "ERROR: could not resolve the nginx container on booking_net" >&2
  exit 1
fi

CURL=(curl -kfsS --max-time 30 --resolve "${APP_DOMAIN}:443:${NGINX_IP}")

"${CURL[@]}" "https://${APP_DOMAIN}/.well-known/health" | grep -q ok

case "$TARGET" in
  backend)
    "${CURL[@]}" "https://${APP_DOMAIN}/api/company-profile/public" >/dev/null
    echo "Backend smoke test passed for ${APP_DOMAIN}"
    ;;
  frontend)
    "${CURL[@]}" "https://${APP_DOMAIN}/" >/dev/null
    echo "Frontend smoke test passed for ${APP_DOMAIN}"
    ;;
  all)
    "${CURL[@]}" "https://${APP_DOMAIN}/" >/dev/null
    "${CURL[@]}" "https://${APP_DOMAIN}/api/company-profile/public" >/dev/null
    echo "Full smoke test passed for ${APP_DOMAIN}"
    ;;
  *)
    echo "Usage: $0 backend|frontend|all" >&2
    exit 1
    ;;
esac
