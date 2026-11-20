#!/usr/bin/env bash
# Create the main branch ruleset that requires this pipeline.
# CI does not run this script, and it does not change settings unless --apply is passed.
set -euo pipefail

repo="${REPO:-rezis-work/lofepilot}"
apply=0
if [[ "${1:-}" == "--apply" ]]; then
  apply=1
fi

checks='[
  {"context": "Lint"},
  {"context": "Typecheck"},
  {"context": "Unit tests"},
  {"context": "Integration tests"},
  {"context": "OpenAPI"},
  {"context": "Docker build"},
  {"context": "Trivy filesystem"},
  {"context": "Trivy image"},
  {"context": "PR title"},
  {"context": "CodeQL"}
]'

body="$(
  jq -n \
    --argjson checks "$checks" \
    '{
      name: "main CI",
      target: "branch",
      enforcement: "active",
      conditions: {
        ref_name: {
          include: ["refs/heads/main"],
          exclude: []
        }
      },
      rules: [
        {
          type: "pull_request",
          parameters: {
            required_approving_review_count: 0,
            dismiss_stale_reviews_on_push: false,
            require_code_owner_review: false,
            require_last_push_approval: false,
            required_review_thread_resolution: false
          }
        },
        {
          type: "required_status_checks",
          parameters: {
            strict_required_status_checks_policy: true,
            do_not_enforce_on_create: false,
            required_status_checks: $checks
          }
        }
      ]
    }'
)"

printf '%s\n' "$body"

if [[ "$apply" -ne 1 ]]; then
  printf '\nDry run. Re-run with --apply to create the ruleset on %s.\n' "$repo" >&2
  exit 0
fi

gh api --method POST "repos/${repo}/rulesets" --input - <<<"$body"
