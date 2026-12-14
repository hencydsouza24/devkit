#!/usr/bin/env bash
# Usage: scripts/release.sh <version>   e.g. scripts/release.sh 0.2.0
# Bumps every version file, commits, and tags. Pushing is left to you.
set -euo pipefail

version="${1:-}"
if [[ ! "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "Usage: $0 <major.minor.patch>" >&2
  exit 1
fi

cd "$(dirname "$0")/.."

if [[ -n "$(git status --porcelain)" ]]; then
  echo "Working tree is not clean. Commit or stash first." >&2
  exit 1
fi
if [[ "$(git branch --show-current)" != "main" ]]; then
  echo "Release from the main branch." >&2
  exit 1
fi
if git rev-parse -q --verify "refs/tags/v$version" >/dev/null; then
  echo "Tag v$version already exists." >&2
  exit 1
fi

npm pkg set version="$version" >/dev/null
perl -0pi -e "s/^version = \".*\"/version = \"$version\"/m" src-tauri/Cargo.toml
(cd src-tauri && cargo update --workspace --quiet)

git add package.json src-tauri/Cargo.toml src-tauri/Cargo.lock
# Nothing to commit when the files already carry this version (first release).
git diff --cached --quiet || git commit -m "chore: release v$version"
git tag -a "v$version" -m "v$version"

echo "Created v$version. Build and publish it from this Mac with:"
echo "  pnpm release:publish"
