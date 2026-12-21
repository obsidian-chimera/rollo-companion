#!/usr/bin/env bash
# Optional maintainer path. Requires the original signing identity and GitHub CLI.
set -euo pipefail
cd "$(dirname "$0")/.."
repo=obsidian-chimera/rollo-companion
python3 scripts/verify_release.py
tag="v$(python3 -c 'import json;print(json.load(open("version.json"))["version"])')"
test "$(gh repo view "$repo" --json visibility --jq .visibility)" = PUBLIC
head=$(gh api "repos/$repo/commits/main" --jq .sha)
test "$(git rev-parse HEAD)" = "$head" || { echo 'Publish from a clean checkout of the current GitHub main commit.' >&2; exit 1; }
test -z "$(git status --porcelain)"
gh release create "$tag" --repo "$repo" --target "$head" --title "Rollo $tag" \
 --notes "$(python3 -c 'import json;print(json.load(open("version.json"))["notes"])')" \
 release/stable.json release/update.json release/Rollo-Android.apk release/Rollo-Windows-x64.exe release/Rollo.html
