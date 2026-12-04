#!/bin/sh
# Writes the browser's public runtime config, then starts Caddy.
set -eu
case "${SUPABASE_PUBLISHABLE_KEY:-}" in
  *service_role*|sb_secret_*) echo "refusing to serve a secret key to browsers" >&2; exit 1 ;;
esac
if [ -n "${SUPABASE_URL:-}" ] && [ -n "${SUPABASE_PUBLISHABLE_KEY:-}" ]; then
  printf '{"supabaseUrl":"%s","supabasePublishableKey":"%s","idleSignOutMinutes":%s,"environmentLabel":"%s"}\n' \
    "$SUPABASE_URL" "$SUPABASE_PUBLISHABLE_KEY" "${IDLE_SIGN_OUT_MINUTES:-30}" "${ENVIRONMENT_LABEL:-}" > /srv/config.json
fi
exec caddy run --config /etc/caddy/Caddyfile --adapter caddyfile
