# Build context: monorepo root (docker build -f apps/api/Dockerfile .)
# pnpm-lock.yaml and packages/shared live at the root.

# Node 22.19+ is required: undici 8 (imported in main.ts) crashes on Node 20 (#736).
FROM node:22-alpine AS base
# Prisma query engine links against OpenSSL, which alpine does not ship by default
RUN apk add --no-cache openssl && corepack enable && corepack prepare pnpm@9.15.4 --activate
WORKDIR /app

FROM base AS builder

# Manifests first so the install layer is reused until the lockfile changes
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json ./apps/api/
COPY packages/shared/package.json ./packages/shared/
RUN pnpm install --frozen-lockfile --ignore-scripts

COPY packages/shared ./packages/shared
COPY apps/api ./apps/api

RUN pnpm --filter @jewelry/shared build \
  && pnpm --filter api db:generate \
  && pnpm --filter api build

# pnpm deploy writes a self-contained copy of the api package with production deps only,
# with @jewelry/shared copied in (its "files": ["dist"]) instead of a workspace symlink.
# The Prisma client is generated per node_modules tree, so it is generated again there.
RUN pnpm --filter api deploy --prod /out \
  && cd /out && node_modules/.bin/prisma generate

FROM node:22-alpine AS runner
RUN apk add --no-cache openssl
WORKDIR /app
ENV NODE_ENV=production

COPY --from=builder --chown=node:node /out ./
# dist is gitignored, and pnpm deploy packs the package like npm pack, so it may skip it
COPY --from=builder --chown=node:node /app/apps/api/dist ./dist

# The Sentry SDK reads SENTRY_RELEASE itself; deploys pass the commit SHA.
ARG SENTRY_RELEASE
ENV SENTRY_RELEASE=$SENTRY_RELEASE

USER node
EXPOSE 4000

# Migrations run before the server starts; if they fail the container exits and the
# orchestrator retries.
CMD ["sh", "-c", "node_modules/.bin/prisma migrate deploy && node dist/main"]
