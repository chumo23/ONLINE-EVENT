# Builds both production images from the monorepo root:
#   docker build -f deploy/Dockerfile --target server -t ves-server .
#   docker build -f deploy/Dockerfile --target web    -t ves-web .
# (docker compose -f deploy/docker-compose.prod.yml build does both.)

FROM node:22-bookworm-slim AS deps
WORKDIR /app
RUN corepack enable
# prisma.config.ts needs a DATABASE_URL even just to generate the client (pnpm install runs
# `prisma generate`). Placeholder for the build only; the real one comes from .env.production.
ENV DATABASE_URL=postgresql://build:build@localhost:5432/build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/client/package.json apps/client/
COPY apps/server/package.json apps/server/
COPY apps/server/prisma apps/server/prisma
COPY apps/server/prisma.config.ts apps/server/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile

FROM deps AS build
COPY . .
RUN pnpm --filter @ves/server db:generate && pnpm --filter @ves/client build

# ---- Game server: Fastify REST (:2568) + Colyseus (:2567) ----
FROM build AS server
ENV NODE_ENV=production
WORKDIR /app/apps/server
EXPOSE 2567 2568
# Apply pending migrations, then start. The shared package is TypeScript source → run with tsx.
CMD ["sh", "-c", "pnpm db:deploy && pnpm start"]

# ---- Web: Caddy serves the built client and proxies /api, /uploads, /colyseus (and /livekit) ----
FROM caddy:2-alpine AS web
COPY --from=build /app/apps/client/dist /srv
COPY deploy/Caddyfile /etc/caddy/Caddyfile
