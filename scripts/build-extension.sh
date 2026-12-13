#!/usr/bin/env bash
# Rebuilds public/downloads/aint-extension.zip (the file students download)
# from the source in extension/. Run after any change to the extension:
#   npm run build-extension
# Remember to raise "version" in extension/manifest.json first.
set -euo pipefail
cd "$(dirname "$0")/.."

out="public/downloads/aint-extension.zip"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

mkdir "$tmp/aint-extension"
cp extension/manifest.json extension/*.js extension/*.html extension/*.css "$tmp/aint-extension/"
rm -f "$out"
(cd "$tmp" && zip -q -r -X - aint-extension) > "$out"

echo "Built $out (version $(grep -o '"version": *"[^"]*"' extension/manifest.json | cut -d'"' -f4))"
