# Secrets checklist

Every variable in `packages/config/src/env.ts` is listed once. Fly secret names match the variable name. Set them on all four apps: `lifepilot-api-staging`, `lifepilot-worker-staging`, `lifepilot-api`, and `lifepilot-worker`. Both processes validate the same schema.

GitHub Actions secrets are the source you copy from. The deploy workflow reads only `FLY_API_TOKEN`. It does not inject the table below into the machines. Import those with `flyctl secrets import`, and do not pass the values on the command line of a logged CI job.

`SENTRY_DSN` stays optional. Leave it unset. `OTEL_EXPORTER_OTLP_ENDPOINT` stays unset, so the process does not export traces. `UPSTASH_REDIS_REST_URL` must be `https://` in staging and production. `UPSTASH_REDIS_URL` must be `rediss://`.

Do not put these values in git, in workflow logs, or in this file.

## Runtime values (fly.toml, not secrets)

| Variable              | Staging                                           | Production                                           | GitHub Actions secret |
| --------------------- | ------------------------------------------------- | ---------------------------------------------------- | --------------------- |
| `NODE_ENV`            | `staging` in `fly.api.toml` and `fly.worker.toml` | `production`, rewritten by the production deploy job | none                  |
| `HOST`                | `0.0.0.0`                                         | `0.0.0.0`                                            | none                  |
| `PORT`                | API `3000`, worker `3001`                         | same                                                 | none                  |
| `OTEL_SERVICE_NAME`   | `lifepilot-api` or `lifepilot-worker`             | same                                                 | none                  |
| `STT_PRIMARY`         | default `openai`                                  | default `openai`                                     | none                  |
| `KIMI_BASE_URL`       | schema default                                    | schema default                                       | none                  |
| `OPENAI_BASE_URL`     | schema default                                    | schema default                                       | none                  |
| `BOG_OAUTH_TOKEN_URL` | schema default                                    | schema default                                       | none                  |
| `BOG_API_BASE_URL`    | schema default                                    | schema default                                       | none                  |

## Required when NODE_ENV is staging or production

Set the same value on the API app and the worker app for that environment. `PUBLIC_API_URL` and `JOBS_BASE_URL` are public URLs. They are still Fly secrets so production and staging can share one toml.

| Variable                     | Fly secret                   | GitHub Actions secret (staging)                                      | GitHub Actions secret (production)                              |
| ---------------------------- | ---------------------------- | -------------------------------------------------------------------- | --------------------------------------------------------------- |
| `PUBLIC_API_URL`             | `PUBLIC_API_URL`             | `STAGING_PUBLIC_API_URL` = `https://lifepilot-api-staging.fly.dev`   | `PRODUCTION_PUBLIC_API_URL` = `https://lifepilot-api.fly.dev`   |
| `DATABASE_URL`               | `DATABASE_URL`               | `STAGING_DATABASE_URL`                                               | `PRODUCTION_DATABASE_URL`                                       |
| `UPSTASH_REDIS_REST_URL`     | `UPSTASH_REDIS_REST_URL`     | `STAGING_UPSTASH_REDIS_REST_URL` (`https://`)                        | `PRODUCTION_UPSTASH_REDIS_REST_URL` (`https://`)                |
| `UPSTASH_REDIS_REST_TOKEN`   | `UPSTASH_REDIS_REST_TOKEN`   | `STAGING_UPSTASH_REDIS_REST_TOKEN`                                   | `PRODUCTION_UPSTASH_REDIS_REST_TOKEN`                           |
| `UPSTASH_REDIS_URL`          | `UPSTASH_REDIS_URL`          | `STAGING_UPSTASH_REDIS_URL` (`rediss://`)                            | `PRODUCTION_UPSTASH_REDIS_URL` (`rediss://`)                    |
| `QSTASH_TOKEN`               | `QSTASH_TOKEN`               | `STAGING_QSTASH_TOKEN`                                               | `PRODUCTION_QSTASH_TOKEN`                                       |
| `QSTASH_CURRENT_SIGNING_KEY` | `QSTASH_CURRENT_SIGNING_KEY` | `STAGING_QSTASH_CURRENT_SIGNING_KEY`                                 | `PRODUCTION_QSTASH_CURRENT_SIGNING_KEY`                         |
| `QSTASH_NEXT_SIGNING_KEY`    | `QSTASH_NEXT_SIGNING_KEY`    | `STAGING_QSTASH_NEXT_SIGNING_KEY`                                    | `PRODUCTION_QSTASH_NEXT_SIGNING_KEY`                            |
| `JOBS_BASE_URL`              | `JOBS_BASE_URL`              | `STAGING_JOBS_BASE_URL` = `https://lifepilot-worker-staging.fly.dev` | `PRODUCTION_JOBS_BASE_URL` = `https://lifepilot-worker.fly.dev` |
| `UPSTASH_VECTOR_REST_URL`    | `UPSTASH_VECTOR_REST_URL`    | `STAGING_UPSTASH_VECTOR_REST_URL`                                    | `PRODUCTION_UPSTASH_VECTOR_REST_URL`                            |
| `UPSTASH_VECTOR_REST_TOKEN`  | `UPSTASH_VECTOR_REST_TOKEN`  | `STAGING_UPSTASH_VECTOR_REST_TOKEN`                                  | `PRODUCTION_UPSTASH_VECTOR_REST_TOKEN`                          |

`JOBS_BASE_URL` is the worker origin only. QStash appends `/jobs/ping`. The worker verifies the raw body. Do not re-serialise that body.

## Optional until a later phase

Leave these unset until the phase in `OPTIONAL_UNTIL`. When you set one, the Fly secret name is the variable name and the GitHub Actions secret is `STAGING_<NAME>` or `PRODUCTION_<NAME>`.

| Variable                           | Promote in                            |
| ---------------------------------- | ------------------------------------- |
| `JWT_SIGNING_KEY`                  | B2.4                                  |
| `KMS_KEY_ID`                       | B16.1                                 |
| `MOONSHOT_API_KEY`                 | B6.2                                  |
| `OPENAI_API_KEY`                   | B6.2                                  |
| `LLM_ROUTES_OVERRIDE`              | B6.2                                  |
| `STT_SECONDARY`                    | B7.2                                  |
| `TTS_PROVIDER`                     | B7.5                                  |
| `AZURE_SPEECH_KEY`                 | B7.5                                  |
| `AZURE_SPEECH_REGION`              | B7.5                                  |
| `BOG_CLIENT_ID`                    | B14.2                                 |
| `BOG_CLIENT_SECRET`                | B14.2                                 |
| `BOG_CALLBACK_URL`                 | B14.3                                 |
| `BOG_CALLBACK_PUBLIC_KEY`          | B14.4                                 |
| `BOG_SUCCESS_URL`                  | B14.3                                 |
| `BOG_FAIL_URL`                     | B14.3                                 |
| `APPLE_IAP_ISSUER_ID`              | B14.7                                 |
| `APPLE_IAP_KEY_ID`                 | B14.7                                 |
| `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` | B14.7                                 |
| `S3_BUCKET`                        | B11.1                                 |
| `S3_REGION`                        | B11.1                                 |
| `S3_ENDPOINT`                      | B11.1                                 |
| `EXPO_ACCESS_TOKEN`                | B5.2                                  |
| `EMAIL_API_KEY`                    | B5.3                                  |
| `TWILIO_ACCOUNT_SID`               | B5.4                                  |
| `TWILIO_AUTH_TOKEN`                | B5.4                                  |
| `SENTRY_DSN`                       | stays optional                        |
| `POSTHOG_KEY`                      | B15.3                                 |
| `OTEL_EXPORTER_OTLP_ENDPOINT`      | stays optional; unset means no export |

## Deploy token and provisioner credentials

These are not application environment variables.

| Name                    | Where it lives                                     | Used by                                               |
| ----------------------- | -------------------------------------------------- | ----------------------------------------------------- |
| `FLY_API_TOKEN`         | GitHub Actions secret, and your shell for rollback | `.github/workflows/deploy.yml`, `scripts/rollback.sh` |
| `NEON_API_KEY`          | your shell only                                    | `infra/provision.sh --apply`                          |
| `UPSTASH_EMAIL`         | your shell only                                    | `infra/provision.sh --apply`                          |
| `UPSTASH_API_KEY`       | your shell only                                    | `infra/provision.sh --apply`                          |
| `CLOUDFLARE_API_TOKEN`  | your shell only                                    | `infra/provision.sh --apply`                          |
| `CLOUDFLARE_ACCOUNT_ID` | your shell only                                    | `infra/provision.sh --apply`                          |

Import secrets from your terminal. `flyctl` reads `NAME=value` lines on stdin. Close the session afterwards so the values are not left on screen. Repeat for the worker app.

```bash
flyctl secrets import --app lifepilot-api-staging
```
