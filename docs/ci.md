# CI

GitHub Actions runs `.github/workflows/ci.yml` on every pull request and on every push to `main`. CodeQL runs from `.github/workflows/codeql.yml` on the same events. A new push to a branch cancels the previous run of that workflow (`ci-<workflow>-<ref>`).

Node comes from `.nvmrc` (26.13.1). pnpm 12.21.0 is installed with `pnpm/action-setup` and `standalone: true`. The runner does not use Corepack. The pnpm store is cached by `actions/setup-node`, and `.turbo` is cached for the lockfile.

`OTEL_EXPORTER_OTLP_ENDPOINT` is not set, so tests do not export spans and a missing collector does not fail the job. `SENTRY_DSN` is not set. It stays optional.

## Jobs

| Check name        | What it runs                                                                                         |
| ----------------- | ---------------------------------------------------------------------------------------------------- |
| Lint              | `pnpm lint`                                                                                          |
| Typecheck         | `pnpm typecheck`                                                                                     |
| Unit tests        | `pnpm exec turbo run test:unit --force`                                                              |
| Integration tests | Postgres 18, Redis 8, and the QStash dev server, then `pnpm exec turbo run test:integration --force` |
| OpenAPI           | `pnpm openapi:export`, then `pnpm openapi:lint`. Uploads `apps/api/openapi.json`                     |
| Docker build      | Builds the `api` and `worker` targets. Does not push                                                 |
| Trivy filesystem  | `trivy fs` for HIGH and CRITICAL vulnerabilities that have a fix                                     |
| Trivy image       | The same scan for both images                                                                        |
| PR title          | Pull requests only. See the title rules below                                                        |
| CodeQL            | JavaScript and TypeScript analysis. SARIF is an artefact until code scanning is enabled              |

The check name is the job `name`. Branch protection matches that string. The checks page groups them under the workflow, so the row may read `CI / Lint` while the status context is `Lint`. Confirm with:

```bash
gh pr checks <pr-number> --repo rezis-work/lofepilot --json name,state
```

## Integration services

The integration job runs on `ubuntu-latest`, which provides Docker.

- Postgres `postgres:18` on port 5432, database `lifepilot`, user `lifepilot`, password `lifepilot`. `DATABASE_URL` points at it.
- Redis `redis:8-alpine` on port 6379. `UPSTASH_REDIS_URL` points at it. A skipped-locally test pings that service. The readiness probe still uses its in-process Upstash REST stub, so the span assertion does not change.
- QStash is `public.ecr.aws/upstash/qstash:latest` with `qstash dev`, published on port 8080, and `host.docker.internal` mapped to the runner. `QSTASH_URL` is `http://127.0.0.1:8080`.

Those URLs are used only when `GITHUB_ACTIONS=true`. A local `pnpm test` still starts Testcontainers and does not migrate a `DATABASE_URL` that happens to be set in the shell. `pnpm test:unit` skips the migration, readiness, Redis service, and QStash delivery files. `pnpm test:integration` runs only those files.

OpenAPI export still does not need `DATABASE_URL`. The OpenAPI job does not set it.

## CodeQL

Code scanning is not enabled on this private repository, so the CodeQL action cannot upload results to the Security tab. The workflow still analyzes JavaScript and TypeScript and uploads the SARIF file as the `codeql-sarif` artefact. After code scanning is turned on in the repository settings, set `upload: always` in `.github/workflows/codeql.yml`.

## Deploy

`.github/workflows/deploy.yml` is not a required check. It runs after the CI workflow succeeds on `main`, and on a manual production dispatch. When `FLY_API_TOKEN` is unset the workflow says so and skips. The run stays green. Do not add the deploy job names to branch protection. See [deploy.md](deploy.md).

## Images

`Dockerfile` has two final targets, `api` and `worker`. Both are multi-stage and run as uid 10001. The image build does not push. B1.7 extends this file for Fly.io.

## Pull request titles and commits

Commits stay Conventional Commits, for example `feat(B1.6): add the CI pipeline`.

Phase pull requests keep the existing title `PR-B1.6: CI pipeline`. The title check accepts either form:

- `PR-B<phase>.<step>: <subject>`
- `<type>: <subject>` or `<type>(<scope>): <subject>` with type `feat`, `fix`, `chore`, `docs`, `ci`, `refactor`, `test`, `perf`, or `build`

A title edit re-runs the workflow so the check updates.

## Branch protection

A pull request cannot change branch protection. Required checks are not enabled by CI. After this pipeline is green, apply them once from a maintainer checkout:

```bash
scripts/branch-protection.sh
```

The script creates a ruleset on `main` that requires a pull request and the check names in the table above. It does not print environment values. Review the request body before confirming. Passing `--apply` sends it. Without `--apply` it only prints the body.
