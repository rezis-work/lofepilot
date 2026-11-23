#!/usr/bin/env bash
# Create missing LifePilot resources for one environment.
# Usage: infra/provision.sh <staging|production> [--apply]
# Without --apply, print the plan and do not call any API.
# GitHub Actions must not run this script. It refuses when GITHUB_ACTIONS=true.
# Command output from providers is discarded so connection strings and tokens
# are not printed. Copy those values from each vendor console.

set -euo pipefail

if [[ "${GITHUB_ACTIONS:-}" == "true" ]]; then
  echo "infra/provision.sh does not run in GitHub Actions." >&2
  exit 1
fi

environment="${1:-}"
apply=0
if [[ "${2:-}" == "--apply" ]]; then
  apply=1
elif [[ -n "${2:-}" ]]; then
  echo "usage: infra/provision.sh <staging|production> [--apply]" >&2
  exit 2
fi

case "$environment" in
  staging)
    fly_api="lifepilot-api-staging"
    fly_worker="lifepilot-worker-staging"
    suffix="staging"
    ;;
  production)
    fly_api="lifepilot-api"
    fly_worker="lifepilot-worker"
    suffix="production"
    ;;
  *)
    echo "usage: infra/provision.sh <staging|production> [--apply]" >&2
    exit 2
    ;;
esac

neon_name="lifepilot-${suffix}"
redis_name="lifepilot-${suffix}"
vector_name="lifepilot-${suffix}"
bucket_name="lifepilot-${suffix}"

echo "Environment: ${environment}"
echo "Fly apps: ${fly_api}, ${fly_worker} in fra"
echo "Neon project: ${neon_name} in aws-eu-central-1 (Postgres 18)"
echo "Upstash Redis: ${redis_name} in eu-central-1 on the Fixed plan, TLS required"
echo "Upstash Vector: ${vector_name} in eu-central-1"
echo "QStash: account token and current/next signing keys. QStash has no per-region database."
echo "Cloudflare R2 bucket: ${bucket_name}. Attach the CDN custom domain in the Cloudflare dashboard."
echo "Secrets are listed in infra/secrets.md. This script does not set Fly secrets and does not print them."

if [[ "$apply" -ne 1 ]]; then
  echo "Dry run. Re-run with --apply to create anything that is missing."
  exit 0
fi

ensure_fly_app() {
  local app="$1"
  if ! command -v flyctl >/dev/null 2>&1; then
    echo "flyctl is not installed. Create ${app} in region fra from https://fly.io/apps." >&2
    return 0
  fi
  if [[ -z "${FLY_API_TOKEN:-}" ]] && ! flyctl auth whoami >/dev/null 2>&1; then
    echo "FLY_API_TOKEN is unset and flyctl is not logged in. Skipping Fly app ${app}." >&2
    return 0
  fi
  if flyctl status --app "$app" >/dev/null 2>&1; then
    echo "Fly app ${app} already exists."
    return 0
  fi
  flyctl apps create "$app" >/dev/null
  echo "Created Fly app ${app}."
}

ensure_fly_app "$fly_api"
ensure_fly_app "$fly_worker"

python3 - "$neon_name" "$redis_name" "$vector_name" "$bucket_name" <<'PY'
import json
import os
import sys
import urllib.error
import urllib.request

neon_name, redis_name, vector_name, bucket_name = sys.argv[1:5]


def request(url, method="GET", payload=None, headers=None):
    data = None if payload is None else json.dumps(payload).encode()
    req = urllib.request.Request(url, data=data, method=method)
    for key, value in (headers or {}).items():
        req.add_header(key, value)
    if payload is not None:
        req.add_header("content-type", "application/json")
    try:
        with urllib.request.urlopen(req, timeout=60) as response:
            raw = response.read()
    except urllib.error.HTTPError as error:
        error.read()
        raise SystemExit(f"{method} {url} failed with HTTP {error.code}. The response body was not printed.") from None
    if not raw:
        return {}
    return json.loads(raw)


def skip(message):
    print(message, file=sys.stderr)


neon_key = os.environ.get("NEON_API_KEY", "")
if not neon_key:
    skip("NEON_API_KEY is unset. Skipping Neon. Create the project in aws-eu-central-1 in the Neon console.")
else:
    headers = {"authorization": f"Bearer {neon_key}", "accept": "application/json"}
    listed = request("https://console.neon.tech/api/v2/projects", headers=headers)
    projects = listed.get("projects", listed if isinstance(listed, list) else [])
    if any(project.get("name") == neon_name for project in projects):
        print(f"Neon project {neon_name} already exists.")
    else:
        request(
            "https://console.neon.tech/api/v2/projects",
            method="POST",
            headers=headers,
            payload={"project": {"name": neon_name, "region_id": "aws-eu-central-1", "pg_version": 18}},
        )
        print(f"Created Neon project {neon_name}. Copy the connection string from the Neon console.")

email = os.environ.get("UPSTASH_EMAIL", "")
upstash_key = os.environ.get("UPSTASH_API_KEY", "")
if not email or not upstash_key:
    skip("UPSTASH_EMAIL or UPSTASH_API_KEY is unset. Skipping Upstash Redis and Vector.")
else:
    import base64

    basic = base64.b64encode(f"{email}:{upstash_key}".encode()).decode()
    headers = {"authorization": f"Basic {basic}", "accept": "application/json"}
    databases = request("https://api.upstash.com/v2/redis/databases", headers=headers)
    rows = databases if isinstance(databases, list) else databases.get("databases", [])
    if any(row.get("database_name") == redis_name or row.get("name") == redis_name for row in rows):
        print(f"Upstash Redis {redis_name} already exists.")
    else:
        request(
            "https://api.upstash.com/v2/redis/database",
            method="POST",
            headers=headers,
            payload={"name": redis_name, "region": "eu-central-1", "tls": True, "plan": "fixed"},
        )
        print(f"Created Upstash Redis {redis_name}. Copy the REST URL, REST token, and rediss URL from the Upstash console.")
    indexes = request("https://api.upstash.com/v2/vector/index", headers=headers)
    vectors = indexes if isinstance(indexes, list) else indexes.get("indexes", [])
    if any(row.get("name") == vector_name for row in vectors):
        print(f"Upstash Vector index {vector_name} already exists.")
    else:
        request(
            "https://api.upstash.com/v2/vector/index",
            method="POST",
            headers=headers,
            payload={
                "name": vector_name,
                "region": "eu-central-1",
                "similarityFunction": "COSINE",
                "dimensionCount": 1536,
            },
        )
        print(f"Created Upstash Vector index {vector_name}. Dimension 1536 is a placeholder until the embedding model is chosen.")

print("QStash is account-scoped. Create the token and the current and next signing keys in the Upstash console. Do not paste them into this script.")

account = os.environ.get("CLOUDFLARE_ACCOUNT_ID", "")
cf_token = os.environ.get("CLOUDFLARE_API_TOKEN", "")
if not account or not cf_token:
    skip("CLOUDFLARE_ACCOUNT_ID or CLOUDFLARE_API_TOKEN is unset. Skipping the R2 bucket. Attach the CDN custom domain in the dashboard after the bucket exists.")
else:
    headers = {"authorization": f"Bearer {cf_token}", "accept": "application/json"}
    listed = request(f"https://api.cloudflare.com/client/v4/accounts/{account}/r2/buckets", headers=headers)
    buckets = (listed.get("result") or {}).get("buckets", [])
    if any(bucket.get("name") == bucket_name for bucket in buckets):
        print(f"R2 bucket {bucket_name} already exists.")
    else:
        request(
            f"https://api.cloudflare.com/client/v4/accounts/{account}/r2/buckets",
            method="POST",
            headers=headers,
            payload={"name": bucket_name},
        )
        print(f"Created R2 bucket {bucket_name}. Attach the custom domain and CDN in the Cloudflare dashboard.")
PY
