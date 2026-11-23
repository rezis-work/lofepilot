#!/usr/bin/env bash
# Roll one Fly app back to an earlier release.
# Usage: scripts/rollback.sh <app> [version]
# Example: scripts/rollback.sh lifepilot-api-staging
#          scripts/rollback.sh lifepilot-api 12
# Requires flyctl and FLY_API_TOKEN. Does not print the token.

set -euo pipefail

if [[ "${1:-}" == "-h" || "${1:-}" == "--help" || $# -lt 1 || $# -gt 2 ]]; then
  echo "usage: scripts/rollback.sh <app> [version]" >&2
  exit 2
fi

app="$1"
version="${2:-}"

if [[ -z "${FLY_API_TOKEN:-}" ]]; then
  echo "FLY_API_TOKEN is not set. Export a Fly deploy token, then re-run." >&2
  exit 1
fi

if ! command -v flyctl >/dev/null 2>&1; then
  echo "flyctl is not on PATH. Install it from https://fly.io/docs/flyctl/install/." >&2
  exit 1
fi

if [[ -n "$version" ]]; then
  echo "Rolling ${app} back to version ${version}."
  flyctl releases rollback "$version" --app "$app" --yes
else
  echo "Rolling ${app} back to the previous release."
  flyctl releases rollback --app "$app" --yes
fi
