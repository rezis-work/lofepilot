# Deploy

LifePilot runs two Fly.io apps in Frankfurt (`fra`): the API and the worker. Each has a staging app and a production app.

| App               | Fly app                    | Config                                       | Public origin                              |
| ----------------- | -------------------------- | -------------------------------------------- | ------------------------------------------ |
| Staging API       | `lifepilot-api-staging`    | `fly.api.toml`                               | `https://lifepilot-api-staging.fly.dev`    |
| Staging worker    | `lifepilot-worker-staging` | `fly.worker.toml`                            | `https://lifepilot-worker-staging.fly.dev` |
| Production API    | `lifepilot-api`            | `fly.api.toml` with `NODE_ENV=production`    | `https://lifepilot-api.fly.dev`            |
| Production worker | `lifepilot-worker`         | `fly.worker.toml` with `NODE_ENV=production` | `https://lifepilot-worker.fly.dev`         |

The images are the existing `api` and `worker` targets in `Dockerfile`. They run as uid 10001, listen with `node --import ./dist/observability/register.js`, and probe `/health/live`. Fly's HTTP checks call `/health/live` and `/health/ready`.

A push to `main` runs the CI workflow. When that workflow succeeds, `.github/workflows/deploy.yml` deploys the staging API and then the staging worker. The API release runs `node dist/migrate-cli.js` once, before the new machines take traffic. That command applies `drizzle/` and does not boot the HTTP server. Migration `0000` stays the hand-written migration. Later schema changes add a new file.

The worker image has no release command. Its `http_service` is public HTTPS so QStash can `POST /jobs/ping`. Signature verification still uses the raw body.

`OTEL_EXPORTER_OTLP_ENDPOINT` is not set, so processes do not export traces. `SENTRY_DSN` is not set. Dev boot and OpenAPI export still do not need `DATABASE_URL`.

## What you do before the first deploy

Nothing in this repository creates Fly apps, Neon projects, Upstash databases, or R2 buckets. CI does not run `infra/provision.sh`.

1. Install [flyctl](https://fly.io/docs/flyctl/install/) and sign in.
2. Create the four apps in `fra`. A dry run lists them. `--apply` creates a Fly app only when `flyctl` is authenticated and the app is missing. It skips a vendor whose token is unset.

   ```bash
   infra/provision.sh staging
   infra/provision.sh staging --apply
   infra/provision.sh production --apply
   ```

3. Neon Postgres in AWS Frankfurt: region `aws-eu-central-1`, Postgres 18, one project per environment (`lifepilot-staging`, `lifepilot-production`). Copy the pooled connection string yourself. Do not paste it into git or into a CI log.
4. Upstash, in `eu-central-1`: a Redis database on the Fixed plan with TLS, and a Vector index. QStash is account-scoped. Create a token plus the current and next signing keys in the Upstash console. `UPSTASH_REDIS_REST_URL` must start with `https://`. `UPSTASH_REDIS_URL` must start with `rediss://`.
5. Cloudflare R2: one bucket per environment. In the dashboard, attach the CDN custom domain. `S3_*` stays optional until B11.1.
6. Set Fly secrets on each app from [infra/secrets.md](../infra/secrets.md). `flyctl secrets import` reads `NAME=value` lines from your terminal. Set the same deployed values on the API app and the worker app. `JOBS_BASE_URL` is the worker origin (`https://lifepilot-worker-staging.fly.dev` or `https://lifepilot-worker.fly.dev`) with no path.
7. Add the GitHub Actions secret `FLY_API_TOKEN` (a Fly deploy token). The deploy workflow reads that name and no other secret.
8. Create a GitHub environment named `production` and add required reviewers. Production dispatch waits on that environment before the API deploy starts. Until the reviewers exist, GitHub will not block the job.

Until `FLY_API_TOKEN` is set, the deploy workflow prints that sentence and skips. The run stays green.

## Deploy

Staging is automatic. Merge to `main`. CI runs. On success, the deploy workflow builds on Fly (`flyctl deploy --remote-only`) and ships the API, then the worker.

Production is manual:

1. Confirm the `production` environment has required reviewers.
2. In the Actions tab, run **Deploy** with the environment input set to `production`.
3. Approve the environment gate. The job rewrites `NODE_ENV` to `production` and deploys `lifepilot-api`, then `lifepilot-worker`.

The workflow does not deploy production on a push.

## Smoke test

After each deploy, the smoke job requests:

- `GET /health/ready` on the API origin
- `GET /health/ready` on the worker origin
- `GET /openapi.json` on the API origin, and checks that the document contains an `openapi` field

A non-200 response fails the job. `/health/ready` stays 503 until Postgres and Redis answer, so a deploy without those secrets fails the smoke job. Roll back with the command below. The smoke job does not print response bodies.

## Rollback

One command rolls a single app back to the previous complete release, or to a version you name:

```bash
export FLY_API_TOKEN
scripts/rollback.sh lifepilot-api-staging
scripts/rollback.sh lifepilot-api 12
```

The script refuses to run without `FLY_API_TOKEN` and does not print the token. Roll the API and the worker separately when both need to move. Rolling the API back does not run a down migration. Restore the previous migration only with a new forward migration.

## Local images

```bash
docker build --target api -t lifepilot-api:local .
docker build --target worker -t lifepilot-worker:local .
```

The image `NODE_ENV` is `production`, so a container without the deployed secrets exits during env validation and does not print the values. `pnpm dev` and `pnpm openapi:export` are unchanged and still run without `DATABASE_URL`.
