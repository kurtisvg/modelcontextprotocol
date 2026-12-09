#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"

HUGO_BIN="${HUGO_BIN:-$(command -v hugo || echo /tmp/opencode/bin/hugo)}"
TAILWIND_BIN="${TAILWIND_BIN:-$(command -v tailwindcss || echo /tmp/opencode/bin/tailwindcss)}"

cd "${ROOT_DIR}"

echo "==> Step 1: Prepare MDX -> Hugo content, static .md, llms.txt, skills, _redirects"
node scripts/prepare-docs.mjs

echo "==> Step 2: Build Tailwind CSS"
mkdir -p .generated/static/assets
"${TAILWIND_BIN}" -i src/input.css -o .generated/static/assets/main.css --minify

echo "==> Step 3: Build Hugo site"
"${HUGO_BIN}" --cleanDestinationDir --minify

echo "==> Done! Output in ${ROOT_DIR}/public"
