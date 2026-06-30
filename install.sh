#!/usr/bin/env bash
set -euo pipefail

REPOSITORY="gnipbao/job-signal-collector"
REF="${JOB_SIGNAL_COLLECTOR_REF:-main}"
CODEX_ROOT="${CODEX_HOME:-${HOME}/.codex}"
DESTINATION="${CODEX_ROOT}/skills/job-signal-collector"
TEMP_DIR=""
SOURCE_DIR=""

info() {
  printf '[job-signal-collector] %s\n' "$1"
}

fail() {
  printf '[job-signal-collector] ERROR: %s\n' "$1" >&2
  exit 1
}

cleanup() {
  if [[ -n "${TEMP_DIR}" && -d "${TEMP_DIR}" ]]; then
    rm -rf "${TEMP_DIR}"
  fi
}
trap cleanup EXIT

node_is_supported() {
  command -v node >/dev/null 2>&1 || return 1
  local major
  major="$(node -p 'Number(process.versions.node.split(".")[0])')"
  [[ "${major}" -ge 18 ]]
}

ensure_node() {
  if node_is_supported && command -v npm >/dev/null 2>&1 && command -v npx >/dev/null 2>&1; then
    return
  fi

  if [[ "$(uname -s)" == "Darwin" ]] && command -v brew >/dev/null 2>&1; then
    info "Installing Node.js 18+ with Homebrew..."
    if brew list --versions node >/dev/null 2>&1; then
      brew upgrade node
    else
      brew install node
    fi
  else
    fail "Node.js 18+, npm, and npx are required. Install Node.js, then rerun this installer."
  fi

  node_is_supported || fail "Node.js was installed but version 18+ is not available on PATH."
  command -v npm >/dev/null 2>&1 || fail "npm is missing after Node.js installation."
  command -v npx >/dev/null 2>&1 || fail "npx is missing after Node.js installation."
}

resolve_source() {
  local script_dir
  script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" >/dev/null 2>&1 && pwd)"
  if [[ -f "${script_dir}/job-signal-collector/SKILL.md" ]]; then
    SOURCE_DIR="${script_dir}/job-signal-collector"
    return
  fi

  command -v curl >/dev/null 2>&1 || fail "curl is required for one-line installation."
  command -v tar >/dev/null 2>&1 || fail "tar is required for one-line installation."
  TEMP_DIR="$(mktemp -d)"
  local archive="${TEMP_DIR}/source.tar.gz"
  info "Downloading ${REPOSITORY}@${REF}..." >&2
  curl -fsSL "https://github.com/${REPOSITORY}/archive/refs/heads/${REF}.tar.gz" -o "${archive}"
  tar -xzf "${archive}" -C "${TEMP_DIR}"

  local extracted="${TEMP_DIR}/job-signal-collector-${REF}/job-signal-collector"
  [[ -f "${extracted}/SKILL.md" ]] || fail "Downloaded archive does not contain job-signal-collector/SKILL.md."
  SOURCE_DIR="${extracted}"
}

ensure_node
resolve_source
mkdir -p "${CODEX_ROOT}/skills"

STAGED="${CODEX_ROOT}/skills/.job-signal-collector.install.$$"
rm -rf "${STAGED}"
cp -R "${SOURCE_DIR}" "${STAGED}"
chmod +x "${STAGED}/scripts/"*.js

info "Running syntax and policy checks..."
node --check "${STAGED}/scripts/jd_harvest.js"
node "${STAGED}/scripts/test_jd_harvest_policy.js" >/dev/null

BACKUP=""
if [[ -e "${DESTINATION}" ]]; then
  BACKUP="${DESTINATION}.backup.$(date +%Y%m%d%H%M%S)"
  mv "${DESTINATION}" "${BACKUP}"
fi

if ! mv "${STAGED}" "${DESTINATION}"; then
  [[ -n "${BACKUP}" && -e "${BACKUP}" ]] && mv "${BACKUP}" "${DESTINATION}"
  fail "Installation failed while activating the skill."
fi

info "Installed to ${DESTINATION}"
[[ -n "${BACKUP}" ]] && info "Previous version preserved at ${BACKUP}"
info "Restart Codex so it reloads the skill list."
