# syntax=docker/dockerfile:1
# Static Angular build served by Caddy. Build from the repo root:
#   docker build -f apps/web/Dockerfile -t repricer-web .
# The image holds no environment values: mount or generate /srv/config.json at
# run time (public values only), e.g. with SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY.
FROM node:22-bookworm-slim AS build
WORKDIR /repo
COPY package.json package-lock.json ./
COPY packages/core/package.json packages/core/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --ignore-scripts
COPY packages/core packages/core
COPY apps/web apps/web
RUN npm run build -w packages/core && cd apps/web && npx ng build

FROM caddy:2-alpine
ENV PORT=8080
COPY apps/web/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /repo/apps/web/dist/web/browser /srv
COPY apps/web/docker-entrypoint.sh /docker-entrypoint.sh
RUN rm -f /srv/config.json /srv/config.example.json \
 && chmod 0555 /docker-entrypoint.sh \
 && adduser -D -H -u 10001 web && chown -R web /srv
USER web
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- "http://127.0.0.1:${PORT}/health" || exit 1
ENTRYPOINT ["/docker-entrypoint.sh"]
