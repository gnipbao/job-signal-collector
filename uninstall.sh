#!/usr/bin/env bash
set -euo pipefail

DESTINATION="${CODEX_HOME:-${HOME}/.codex}/skills/job-signal-collector"

if [[ ! -e "${DESTINATION}" ]]; then
  printf 'job-signal-collector is not installed at %s\n' "${DESTINATION}"
  exit 0
fi

REMOVED="${DESTINATION}.removed.$(date +%Y%m%d%H%M%S)"
mv "${DESTINATION}" "${REMOVED}"
printf 'Skill disabled and preserved at %s\n' "${REMOVED}"
printf 'Restart Codex so it reloads the skill list.\n'

