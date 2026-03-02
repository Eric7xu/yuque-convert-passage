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

    # Keep caller-provided env vars (e.g. EXPORT_PATH=... bash scripts/export.sh).
    if [[ -n "${!key+x}" ]]; then
      continue
    fi

    printf -v "$key" '%s' "$value"
    export "$key"
  done < "$env_file"
}

if [[ -f "$ENV_FILE" ]]; then
  load_env_file "$ENV_FILE"
else
  echo "Missing env file: $ENV_FILE"
  echo "Create one from .env.yuque.example first."
  exit 1
fi

MODE="${MODE:-pdf}"
VENDOR_DIR="${VENDOR_DIR:-$ROOT_DIR/.vendor/yuque-pdf-exporter}"
OVERRIDES_DIR="${OVERRIDES_DIR:-$ROOT_DIR/overrides/yuque-pdf-exporter}"
COOKIE_FILE="${COOKIE_FILE:-$ROOT_DIR/.runtime/cookies.json}"
LOG_DIR="${LOG_DIR:-$ROOT_DIR/logs}"
EXPORT_PATH="${EXPORT_PATH:-$ROOT_DIR/output}"
MARKDOWN_DIR="${MARKDOWN_DIR:-$EXPORT_PATH}"
DOWNLOAD_IMAGE="${DOWNLOAD_IMAGE:-true}"
UPDATE_MDIMG_URL="${UPDATE_MDIMG_URL:-false}"
REPLACE_IMAGE_HOST="${REPLACE_IMAGE_HOST:-}"
PUPPETEER_EXECUTABLE_PATH="${PUPPETEER_EXECUTABLE_PATH:-}"

normalize_path() {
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

  echo "$raw_path"
}

resolve_project_path() {
  local raw_path="$1"
  raw_path="$(normalize_path "$raw_path")"
  if [[ -z "$raw_path" ]]; then
    echo ""
    return 0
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

normalize_executable_path() {
  local raw_path="$1"
  raw_path="$(normalize_path "$raw_path")"
  if [[ -z "$raw_path" ]]; then
    echo ""
    return 0
  fi
  if [[ "$raw_path" == "~/"* ]]; then
    raw_path="${HOME}/${raw_path#~/}"
  fi
  echo "$raw_path"
}

EXPORT_PATH="$(resolve_project_path "$EXPORT_PATH")"
MARKDOWN_DIR="$(resolve_project_path "$MARKDOWN_DIR")"
COOKIE_FILE="$(resolve_project_path "$COOKIE_FILE")"
VENDOR_DIR="$(resolve_project_path "$VENDOR_DIR")"
OVERRIDES_DIR="$(resolve_project_path "$OVERRIDES_DIR")"
LOG_DIR="$(resolve_project_path "$LOG_DIR")"
PUPPETEER_EXECUTABLE_PATH="$(normalize_executable_path "$PUPPETEER_EXECUTABLE_PATH")"

mkdir -p "$EXPORT_PATH" "$LOG_DIR" "$(dirname "$COOKIE_FILE")"

if [[ ! -d "$VENDOR_DIR" ]]; then
  echo "Vendor directory not found: $VENDOR_DIR"
  echo "Run scripts/setup.sh first."
  exit 1
fi

apply_overrides() {
  if [[ -d "$OVERRIDES_DIR" ]]; then
    cp -a "$OVERRIDES_DIR"/. "$VENDOR_DIR"/
  fi
}

apply_overrides

VENDOR_COOKIE_FILE="$VENDOR_DIR/cookies.json"
if [[ -f "$COOKIE_FILE" ]]; then
  cp "$COOKIE_FILE" "$VENDOR_COOKIE_FILE"
else
  rm -f "$VENDOR_COOKIE_FILE"
fi

if [[ ! -f "$COOKIE_FILE" ]]; then
  if [[ -z "${YUQUE_USER:-}" || -z "${YUQUE_PASSWORD:-}" ]]; then
    echo "No cookie found and no credentials provided."
    echo "Set YUQUE_USER + YUQUE_PASSWORD in .env.yuque for first login."
    exit 1
  fi
fi

timestamp="$(date +%Y%m%d-%H%M%S)"
log_file="$LOG_DIR/${MODE}-${timestamp}.log"

echo "Mode: $MODE"
echo "Export path: $EXPORT_PATH"
echo "Log file: $log_file"

run_export() {
  (
    cd "$VENDOR_DIR"
    export EXPORT_PATH
    export MARKDOWN_DIR
    export DOWNLOAD_IMAGE
    export UPDATE_MDIMG_URL
    export REPLACE_IMAGE_HOST
    if [[ -n "$PUPPETEER_EXECUTABLE_PATH" ]]; then
      export PUPPETEER_EXECUTABLE_PATH
    fi

    # Avoid accidentally using shell's USER variable as yuque username.
    unset USER PASSWORD
    if [[ -n "${YUQUE_USER:-}" ]]; then export USER="$YUQUE_USER"; fi
    if [[ -n "${YUQUE_PASSWORD:-}" ]]; then export PASSWORD="$YUQUE_PASSWORD"; fi

    case "$MODE" in
      pdf)
        node export-pdf.js
        ;;
      md)
        node main.js
        ;;
      image)
        python3 export-image.py
        ;;
      *)
        echo "Unsupported MODE: $MODE (allowed: pdf|md|image)"
        exit 1
        ;;
    esac
  )
}

set +e
run_export 2>&1 | tee "$log_file"
status="${PIPESTATUS[0]}"
set -e

if [[ -f "$VENDOR_COOKIE_FILE" ]]; then
  cp "$VENDOR_COOKIE_FILE" "$COOKIE_FILE"
fi

if [[ "$status" -ne 0 ]]; then
  echo "Export failed with status $status. Check log: $log_file"
  exit "$status"
fi

echo "Export finished successfully."
