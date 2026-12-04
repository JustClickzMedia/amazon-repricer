# syntax=docker/dockerfile:1
# Build from the repo root:  docker build -f apps/api/Dockerfile -t repricer-api .
FROM node:22-bookworm-slim AS build
WORKDIR /repo
COPY package.json package-lock.json ./
COPY packages/core/package.json packages/core/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --ignore-scripts
COPY packages/core packages/core
COPY apps/api apps/api
RUN npm run build -w packages/core && npm run build -w apps/api \
 && npm prune --omit=dev --ignore-scripts

FROM node:22-bookworm-slim
ENV NODE_ENV=production PORT=8080
WORKDIR /app
RUN groupadd --system repricer && useradd --system --gid repricer --no-create-home repricer
COPY --from=build --chown=repricer:repricer /repo/node_modules ./node_modules
COPY --from=build --chown=repricer:repricer /repo/packages/core/package.json ./node_modules/@repricer/core/package.json
COPY --from=build --chown=repricer:repricer /repo/packages/core/dist ./node_modules/@repricer/core/dist
COPY --from=build --chown=repricer:repricer /repo/apps/api/dist ./dist
COPY --from=build --chown=repricer:repricer /repo/apps/api/package.json ./package.json
USER repricer
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/main.js"]
