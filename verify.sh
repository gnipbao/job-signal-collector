#!/usr/bin/env bash
set -euo pipefail

SKILL_DIR="${1:-${CODEX_HOME:-${HOME}/.codex}/skills/job-signal-collector}"

[[ -f "${SKILL_DIR}/SKILL.md" ]] || {
  printf 'SKILL.md not found at %s\n' "${SKILL_DIR}" >&2
  exit 1
}

command -v node >/dev/null 2>&1 || {
  printf 'Node.js 18+ is required.\n' >&2
  exit 1
}

NODE_MAJOR="$(node -p 'Number(process.versions.node.split(".")[0])')"
[[ "${NODE_MAJOR}" -ge 18 ]] || {
  printf 'Node.js 18+ is required; found %s.\n' "$(node --version)" >&2
  exit 1
}

node --check "${SKILL_DIR}/scripts/jd_harvest.js"
node --check "${SKILL_DIR}/scripts/summarize_firecrawl_crawl.js"
node "${SKILL_DIR}/scripts/test_jd_harvest_policy.js"
printf 'Installation verified: %s\n' "${SKILL_DIR}"

