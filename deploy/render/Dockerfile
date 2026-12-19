# Single-container image for hosts that give you ONE port and terminate HTTPS for you
# (Render free web service, Railway, Koyeb…). Caddy listens on $PORT, serves the built
# client and proxies /api, /uploads and /colyseus to the game server on localhost.
#   docker build -f deploy/render/Dockerfile -t ves-render .
FROM node:22-bookworm-slim AS build
WORKDIR /app
RUN corepack enable
# prisma generate needs some DATABASE_URL at build time; the real one comes from the host.
ENV DATABASE_URL=postgresql://build:build@localhost:5432/build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/client/package.json apps/client/
COPY apps/server/package.json apps/server/
COPY apps/server/prisma apps/server/prisma
COPY apps/server/prisma.config.ts apps/server/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm --filter @ves/server db:generate && pnpm --filter @ves/client build

FROM caddy:2-alpine AS caddy

FROM build
COPY --from=caddy /usr/bin/caddy /usr/bin/caddy
COPY deploy/render/Caddyfile /etc/caddy/Caddyfile
ENV NODE_ENV=production \
    CLIENT_DIST=/app/apps/client/dist \
    XDG_DATA_HOME=/tmp/caddy-data \
    XDG_CONFIG_HOME=/tmp/caddy-config
CMD ["sh", "/app/deploy/render/start.sh"]
