# LifePilot

Backend for LifePilot, an AI personal life manager that turns voice and chat into tasks, reminders, schedules, and plans.

This repository is a pnpm + Turborepo monorepo. The API and the worker are NestJS applications on the Fastify adapter. Shared zod schemas live in `@lifepilot/shared`. Environment validation lives in `@lifepilot/config`. Drizzle talks to PostgreSQL. Upstash Redis, QStash beyond a local delivery probe, LLM, and Bank of Georgia clients are not wired in yet.

## Requirements

- Node.js 26 LTS (`.nvmrc` pins 26.13.1, the current Active LTS)
- pnpm 12.21.0
- Docker, for the local stack and for `pnpm test` (the migration test and the QStash delivery test start containers)

Node 26 does not ship Corepack. Install pnpm with:

```bash
npm install -g pnpm@12.21.0
```

## Setup

```bash
pnpm install
```

## Scripts

| Script                  | What it does                                                                                  |
| ----------------------- | --------------------------------------------------------------------------------------------- |
| `pnpm dev`              | Builds shared packages, then boots the API on port 3000 and the worker on port 3001           |
| `pnpm build`            | Compiles shared packages, the API, the worker, and the scripts                                |
| `pnpm lint`             | ESLint (type-aware in TypeScript packages)                                                    |
| `pnpm typecheck`        | `tsc --noEmit` with `strict` on                                                               |
| `pnpm test`             | Vitest. Health checks, the env schema, a Postgres migration test, and a local QStash delivery |
| `pnpm test:unit`        | The same suite without the Docker migration, readiness, and QStash delivery tests             |
| `pnpm test:integration` | Those Docker tests. On GitHub Actions they use the Postgres, Redis, and QStash services       |
| `pnpm db:migrate`       | Apply `drizzle/` to `DATABASE_URL` after the API and script build                             |
| `pnpm db:seed`          | Insert the demo user `demo@lifepilot.local`. Safe to run again                                |
| `pnpm db:generate`      | Write a SQL migration from `apps/api/src/db/schema.ts`                                        |
| `pnpm qstash:smoke`     | Publish one signed ping through the local QStash server to the worker                         |
| `pnpm openapi:export`   | Write `apps/api/openapi.json` from the Nest routes. Does not need `DATABASE_URL`              |
| `pnpm openapi:lint`     | Export the spec, then Spectral-lint it with `.spectral.yaml`                                  |
| `pnpm format`           | Prettier                                                                                      |

## Environment

Copy `.env.example` to `.env` for local development. `.env` is gitignored. Do not put real secrets in either file.

`@lifepilot/config` validates the environment before `NestFactory.create`. A missing or malformed variable throws `EnvValidationError` and the process exits. The message names each variable and the problem. It does not print the value.

| Tier     | When it is required                                                                                                                                                                                                                                                                                             |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| runtime  | Always. Unset `NODE_ENV`, `HOST`, and `PORT` fall back to `development`, `0.0.0.0`, and 3000 (API) or 3001 (worker). Public base URLs for Kimi, OpenAI, and BOG have defaults. `OTEL_SERVICE_NAME` defaults to `lifepilot-api` or `lifepilot-worker`.                                                           |
| deployed | `NODE_ENV` is `staging` or `production`. This is the B1 infrastructure set: `DATABASE_URL`, Upstash Redis, QStash, Vector, `PUBLIC_API_URL`, and `JOBS_BASE_URL`. `DATABASE_URL` stays optional for HTTP boot in `development` and `test`. Migrate, seed, and `createDatabase` require it in every environment. |
| optional | Not required yet. A value that is present must still be well formed. `OPTIONAL_UNTIL` in `packages/config/src/env.ts` names the phase that should promote the key to deployed.                                                                                                                                  |

HTTP boot in `development` and `test` does not need integration credentials. Blank values count as unset. In deployed environments the platform secret store injects variables into the process environment. That environment wins over `.env`, and `.env` is not read when `NODE_ENV` is `test`, `staging`, or `production`.

Leave `PORT` unset in the shared `.env` when `pnpm dev` starts both processes. One `PORT` would apply to both.

Nest does not open Postgres during boot, and `AppModule` does not import `DatabaseModule`. `pnpm dev`, `GET /health`, and `pnpm --filter @lifepilot/api openapi:export` still succeed when `DATABASE_URL` is unset. `pnpm db:migrate` and `pnpm db:seed` exit with `EnvValidationError` when it is missing, and they do not print the URL. Readiness checks the database lazily on `GET /health/ready` with a short-lived client, so a missing or down database fails that probe and does not stop the process from booting.

## Local stack

```bash
docker compose up -d --wait
cp .env.example .env
pnpm db:migrate
pnpm db:seed
```

| Service             | Address                                 | What it is                                                   |
| ------------------- | --------------------------------------- | ------------------------------------------------------------ |
| Postgres 18         | `localhost:5432`                        | `postgres://lifepilot:lifepilot@localhost:5432/lifepilot`    |
| Redis               | `localhost:6379`                        | Offline Redis. Deployed cache stays on Upstash               |
| MinIO-compatible S3 | `localhost:9000` (console `9001`)       | Silo image. User `lifepilot`, password `lifepilot`           |
| Mailpit             | SMTP `1025`, UI `http://127.0.0.1:8025` | Local email inbox                                            |
| OTel collector      | gRPC `4317`, HTTP `4318`                | Prints OTLP to its log. Apps export when the endpoint is set |
| QStash dev server   | `http://127.0.0.1:8080` (logs `8081`)   | `qstash dev`. Reaches the host as `host.docker.internal`     |

To prove a signed delivery, start the worker with the `.env` from `.env.example` (it contains the published local-dev signing keys) and run:

```bash
pnpm --filter @lifepilot/worker dev
pnpm qstash:smoke
```

`POST /jobs/ping` checks `Upstash-Signature` against the raw body bytes. It returns 401 or 503 as `application/problem+json` otherwise, and the response does not include the signature or the body. The job package, retries, and DLQ arrive in B4.2. The route is not part of the public OpenAPI document.

## Health

`GET /health` and `GET /health/live` on both processes return `200` and JSON. Neither checks dependencies.

```json
{ "status": "ok", "service": "api" }
```

The worker reports `"service": "worker"`.

`GET /health/ready` reads the process environment on that request and pings Postgres (`select 1`) and Redis. Redis uses `UPSTASH_REDIS_REST_URL` plus `UPSTASH_REDIS_REST_TOKEN` when both are set (Upstash REST `GET /ping`), and otherwise `UPSTASH_REDIS_URL` (the compose Redis). A missing target or a failed ping returns `503` `application/problem+json`. The detail is a fixed sentence. It does not include the URL, password, or token. `/health` stays `200` while readiness is failing.

## Logs and traces

Each HTTP response writes one pino JSON line: `requestId`, `traceId`, method, path (no query string), status, and duration. Request and response bodies, auth headers, cookies, `Upstash-Signature`, tokens, passwords, emails, and phone numbers are redacted. Tests leave the logger silent unless a test captures it.

OpenTelemetry starts from `apps/*/src/observability/register.ts` before the Nest app is imported (`node --import` on `start` and `dev`, and the first import in `main.ts`). It instruments HTTP, `pg`, ioredis, and undici (outbound fetch to Upstash, LLM providers, and BOG). Spans export OTLP/HTTP to `OTEL_EXPORTER_OTLP_ENDPOINT` (the compose collector is `http://127.0.0.1:4318`). When that variable is unset, which is the test default, the process does not export.

`SENTRY_DSN` stays optional. A missing DSN does not block boot. When it is set, Sentry events carry the active OpenTelemetry trace id. Sentry does not install its own tracer.

Send `X-Request-Id` to correlate a call. The API and the worker echo it. A missing or unsafe value is replaced with a UUID. Problem `traceId` is the OpenTelemetry trace id while a span is active, and the request id otherwise. The log line includes both.

## Errors

Failed HTTP calls return RFC 9457 `application/problem+json`:

```json
{
  "type": "urn:lifepilot:problem:validation-error",
  "title": "Validation failed",
  "status": 400,
  "traceId": "client-123",
  "detail": "The request failed validation.",
  "instance": "/v1/example",
  "errors": [
    {
      "path": "service",
      "code": "invalid_value",
      "message": "Invalid option: expected one of \"api\"|\"worker\""
    }
  ]
}
```

`type`, `title`, `status`, and `traceId` are always present. `detail` and `instance` are present when they add information. `errors` is present for zod validation. Unknown failures stay a generic 500. The response does not include the stack or the rejected value. Boot-time environment errors still exit in `main.ts` before Nest, so this filter does not see them.

Request bodies on the API are validated with `ZodValidationPipe` and a schema from `@lifepilot/shared`.

## OpenAPI

With the API running, the UI is at `http://localhost:3000/docs` and the document is at `http://localhost:3000/openapi.json`.

```bash
pnpm --filter @lifepilot/api openapi:export
pnpm --filter @lifepilot/api openapi:lint
```

The export boots the API module and writes `apps/api/openapi.json`. That file is gitignored. CI in B1.6 publishes it. Spectral uses `.spectral.yaml`. Generating the document does not connect to Postgres. `users` is not in this spec; B2.1 extends that table.

## CI

Pull requests and pushes to `main` run lint, typecheck, unit tests, integration tests, OpenAPI export and lint, a Docker build, Trivy, and CodeQL. Required check names and the one-shot branch-protection command are in [docs/ci.md](docs/ci.md). A green CI run on `main` deploys staging. The steps, the secrets checklist, and rollback are in [docs/deploy.md](docs/deploy.md). `pnpm dev` and OpenAPI export still do not need `DATABASE_URL`.

## Layout

```
apps/api/          NestJS REST API (Fastify). src/db is the Drizzle client and schema
apps/worker/       NestJS HTTP app. POST /jobs/ping is the local QStash probe
apps/admin/        Next.js console (later)
packages/shared/   zod schemas and types
packages/config/   tsconfig, ESLint, and the environment schema
packages/llm/      Kimi and OpenAI gateway (later)
packages/jobs/     QStash publisher and receiver (later)
packages/vector/   Upstash Vector client (later)
packages/bog/      Bank of Georgia client (later)
packages/crypto/   envelope encryption (later)
scripts/           migrate, seed, and the QStash smoke script
config/            llm route table (later)
drizzle/           SQL migrations
docker-compose.yml local Postgres, Redis, MinIO, Mailpit, OTel, QStash
Dockerfile         api and worker images (multi-stage, non-root)
fly.api.toml       Fly API app in fra. Release command applies migrations
fly.worker.toml    Fly worker app in fra. Public HTTPS for QStash
infra/             Idempotent provisioning scripts. Not run by CI
.github/workflows  CI, CodeQL, and deploy
evals/ load/ infra/ docs/
```

Workspace members are `apps/api`, `apps/worker`, `packages/shared`, `packages/config`, and `scripts`. Add a package to `pnpm-workspace.yaml` when its PR starts.
