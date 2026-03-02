#!/usr/bin/env bash
set -Eeuo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

if [[ $# -lt 1 ]]; then
  echo "Usage: bash scripts/export-single-doc.sh <doc_url> [file_name]"
  echo "Example:"
  echo "  bash scripts/export-single-doc.sh 'https://www.yuque.com/<owner>/<book_slug>/<doc_slug>' '单篇验收'"
  exit 1
fi

doc_url="$1"
file_name="${2:-}"

if [[ -n "$file_name" ]]; then
  TARGET_DOC_URL="$doc_url" TARGET_DOC_FILENAME="$file_name" MODE=pdf bash "$ROOT_DIR/scripts/export.sh"
else
  TARGET_DOC_URL="$doc_url" MODE=pdf bash "$ROOT_DIR/scripts/export.sh"
fi
