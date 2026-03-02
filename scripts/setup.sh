#!/usr/bin/env bash
set -Eeuo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="${ENV_FILE:-$ROOT_DIR/.env.yuque}"

load_env_file() {
  local env_file="$1"
  local line key value
  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line%$'\r'}"
    [[ "$line" =~ ^[[:space:]]*$ ]] && continue
    [[ "$line" =~ ^[[:space:]]*# ]] && continue
    [[ "$line" == *=* ]] || continue

    key="${line%%=*}"
    value="${line#*=}"

    key="${key#"${key%%[![:space:]]*}"}"
    key="${key%"${key##*[![:space:]]}"}"
    value="${value#"${value%%[![:space:]]*}"}"
    value="${value%"${value##*[![:space:]]}"}"

    if [[ "$value" =~ ^\".*\"$ ]]; then
      value="${value:1:${#value}-2}"
    elif [[ "$value" =~ ^\'.*\'$ ]]; then
      value="${value:1:${#value}-2}"
    fi

    if [[ ! "$key" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]]; then
      echo "Skip invalid env key: $key"
      continue
    fi

    if [[ -n "${!key+x}" ]]; then
      continue
    fi

    printf -v "$key" '%s' "$value"
    export "$key"
  done < "$env_file"
}

if [[ -f "$ENV_FILE" ]]; then
  load_env_file "$ENV_FILE"
fi

VENDOR_REPO="${VENDOR_REPO:-https://github.com/learner0904/yuque-pdf-exporter.git}"
VENDOR_REF="${VENDOR_REF:-master}"
VENDOR_DIR="${VENDOR_DIR:-$ROOT_DIR/.vendor/yuque-pdf-exporter}"
OVERRIDES_DIR="${OVERRIDES_DIR:-$ROOT_DIR/overrides/yuque-pdf-exporter}"
UPDATE_VENDOR="${UPDATE_VENDOR:-false}"

require_cmd() {
  if ! command -v "$1" >/dev/null 2>&1; then
    echo "Missing command: $1"
    exit 1
  fi
}

resolve_project_path() {
  local raw_path="$1"
  if [[ -z "$raw_path" ]]; then
    echo ""
    return 0
  fi

  if command -v wslpath >/dev/null 2>&1; then
    if [[ "$raw_path" =~ ^[A-Za-z]:\\\\ ]] || [[ "$raw_path" =~ ^[A-Za-z]:/ ]]; then
      wslpath -u "$raw_path"
      return 0
    fi
  fi

  if [[ "$raw_path" == "~/"* ]]; then
    raw_path="${HOME}/${raw_path#~/}"
  fi

  if [[ "$raw_path" == /* ]]; then
    echo "$raw_path"
  else
    echo "$ROOT_DIR/${raw_path#./}"
  fi
}

apply_overrides() {
  if [[ ! -d "$OVERRIDES_DIR" ]]; then
    echo "No overrides found: $OVERRIDES_DIR"
    return 0
  fi

  echo "Apply local overrides from: $OVERRIDES_DIR"
  cp -a "$OVERRIDES_DIR"/. "$VENDOR_DIR"/
}

echo "[1/5] Check prerequisites..."
require_cmd git
require_cmd node
require_cmd corepack
require_cmd python3

echo "[2/5] Enable corepack (idempotent)..."
corepack enable >/dev/null 2>&1 || true
if ! command -v yarn >/dev/null 2>&1; then
  corepack prepare yarn@stable --activate >/dev/null 2>&1 || true
fi
require_cmd yarn

VENDOR_DIR="$(resolve_project_path "$VENDOR_DIR")"
OVERRIDES_DIR="$(resolve_project_path "$OVERRIDES_DIR")"

echo "[3/5] Prepare vendor repo..."
mkdir -p "$(dirname "$VENDOR_DIR")"

if [[ -d "$VENDOR_DIR/.git" ]]; then
  echo "Vendor exists: $VENDOR_DIR"
  if [[ "$UPDATE_VENDOR" == "true" ]]; then
    git -C "$VENDOR_DIR" fetch origin "$VENDOR_REF"
    git -C "$VENDOR_DIR" checkout "$VENDOR_REF"
    git -C "$VENDOR_DIR" pull --ff-only origin "$VENDOR_REF"
  else
    echo "Skip update. Set UPDATE_VENDOR=true to pull latest upstream."
  fi
else
  git clone --depth=1 --branch "$VENDOR_REF" "$VENDOR_REPO" "$VENDOR_DIR"
fi

echo "[4/5] Install dependencies with yarn..."
(
  cd "$VENDOR_DIR"
  if ! yarn install --immutable; then
    if ! yarn install --frozen-lockfile; then
      yarn install
    fi
  fi
)

echo "[5/5] Apply overrides..."
apply_overrides

echo
echo "Setup completed."
echo "Next:"
echo "  1) cp .env.yuque.example .env.yuque"
echo "  2) edit .env.yuque (set YUQUE_USER/YUQUE_PASSWORD and EXPORT_PATH)"
echo "  3) run: bash scripts/export-single-doc.sh <doc_url> <file_name>"
