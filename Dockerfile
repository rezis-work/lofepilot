# syntax=docker/dockerfile:1
# Multi-stage images for the API and the worker. Build only. B1.7 extends
# these targets for Fly.io and does not start from a different Dockerfile.

FROM node:26.13.1-bookworm-slim AS base
ENV PNPM_HOME=/pnpm
ENV PATH="${PNPM_HOME}:${PATH}"
ENV CI=true
RUN npm install -g --allow-scripts=pnpm pnpm@12.21.0
WORKDIR /app

FROM base AS build
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 make g++ git ca-certificates \
  && rm -rf /var/lib/apt/lists/*
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc turbo.json tsconfig.base.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/worker/package.json apps/worker/package.json
COPY packages/config/package.json packages/config/package.json
COPY packages/shared/package.json packages/shared/package.json
COPY scripts/package.json scripts/package.json
RUN pnpm install --frozen-lockfile
COPY apps ./apps
COPY packages ./packages
COPY scripts ./scripts
COPY drizzle ./drizzle
RUN pnpm build \
  && pnpm --filter @lifepilot/api deploy --prod /out/api \
  && pnpm --filter @lifepilot/worker deploy --prod /out/worker

FROM node:26.13.1-bookworm-slim AS runtime
# The bundled npm tree has fixable highs. The process does not need npm or Corepack.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
  && rm -f /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
  && groupadd --system --gid 10001 app \
  && useradd --system --uid 10001 --gid app --create-home --shell /usr/sbin/nologin app
WORKDIR /app
ENV NODE_ENV=production

FROM runtime AS api
COPY --from=build --chown=app:app /out/api /app
COPY --from=build --chown=app:app /app/drizzle /drizzle
USER app
EXPOSE 3000
CMD ["node", "--import", "./dist/observability/register.js", "dist/main.js"]

FROM runtime AS worker
COPY --from=build --chown=app:app /out/worker /app
USER app
EXPOSE 3001
CMD ["node", "--import", "./dist/observability/register.js", "dist/main.js"]
