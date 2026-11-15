# LifePilot

Backend for LifePilot, an AI personal life manager that turns voice and chat into tasks, reminders, schedules, and plans.

This repository is a pnpm + Turborepo monorepo. The API and the worker are NestJS applications on the Fastify adapter. Shared zod schemas live in `@lifepilot/shared`. Postgres, Upstash, LLM, and Bank of Georgia clients are not wired in yet; the directories below are reserved for them.

## Requirements

- Node.js 26 LTS (`.nvmrc` pins 26.13.1, the current Active LTS)
- pnpm 12.21.0

Node 26 does not ship Corepack. Install pnpm with:

```bash
npm install -g pnpm@12.21.0
```

## Setup

```bash
pnpm install
```

## Scripts

| Script           | What it does                                                                            |
| ---------------- | --------------------------------------------------------------------------------------- |
| `pnpm dev`       | Builds `@lifepilot/shared`, then boots the API on port 3000 and the worker on port 3001 |
| `pnpm build`     | Compiles shared, the API, and the worker                                                |
| `pnpm lint`      | ESLint (type-aware in TypeScript packages)                                              |
| `pnpm typecheck` | `tsc --noEmit` with `strict` on                                                         |
| `pnpm test`      | Vitest, including a Supertest smoke test for `GET /health` on each app                  |
| `pnpm format`    | Prettier                                                                                |

`PORT` and `HOST` override the listen address for whichever process you start. They are read, not schema-checked; validated environment loading arrives in PR-B1.2.

## Health

`GET /health` on both processes returns `200` and JSON:

```json
{ "status": "ok", "service": "api" }
```

The worker reports `"service": "worker"`. This is a process liveness check. Readiness probes (Postgres, Upstash Redis) arrive in PR-B1.5.

## Layout

```
apps/api/          NestJS REST API (Fastify). modules/, common/, db/ are reserved
apps/worker/       NestJS HTTP app. src/jobs/ will receive QStash deliveries
apps/admin/        Next.js console (later)
packages/shared/   zod schemas and types
packages/config/   tsconfig preset and ESLint flat config
packages/llm/      Kimi and OpenAI gateway (later)
packages/jobs/     QStash publisher and receiver (later)
packages/vector/   Upstash Vector client (later)
packages/bog/      Bank of Georgia client (later)
packages/crypto/   envelope encryption (later)
config/            llm route table (later)
drizzle/           SQL migrations (later)
evals/ load/ infra/ docs/
```

Only `apps/api`, `apps/worker`, `packages/shared`, and `packages/config` are pnpm workspace members. Add a package to `pnpm-workspace.yaml` when its PR starts.
