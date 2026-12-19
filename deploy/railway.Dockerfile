# Game server image for Railway (or any host that runs a Dockerfile and gives one port in $PORT).
# Railway picks this file up through /railway.json. Only the server and the shared package are
# installed; the website is built and hosted separately (Vercel, see apps/client/vercel.json).
#   docker build -f deploy/railway.Dockerfile -t snow-town-server .
FROM node:24-bookworm-slim
WORKDIR /app
RUN corepack enable

# Dependencies first (cached while only source files change). prisma generate runs on install
# and needs no database.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/client/package.json apps/client/
COPY apps/server/package.json apps/server/prisma.config.ts apps/server/
COPY apps/server/prisma apps/server/prisma
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile --filter "@ves/server..."

COPY packages/shared packages/shared
COPY apps/server apps/server

ENV NODE_ENV=production
WORKDIR /app/apps/server
# One public port ($PORT from the host): the API, /uploads and /colyseus all answer on it.
# With DATA_BACKEND=postgres the database migrations run first.
CMD ["sh", "-c", "if [ \"$DATA_BACKEND\" != \"firebase\" ]; then pnpm db:deploy; fi; exec pnpm start"]
