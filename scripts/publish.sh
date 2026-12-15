#!/usr/bin/env bash
# Usage: scripts/publish.sh            (after scripts/release.sh <version>)
# Checks, builds and signs the tagged version on this Mac, then publishes it to GitHub.
# Backup when this Mac is unavailable: gh workflow run release.yml --ref v<version>
set -euo pipefail

cd "$(dirname "$0")/.."

version="$(node -p "require('./package.json').version")"
tag="v$version"
repo="hencydsouza24/devkit"
target="aarch64-apple-darwin"
bundle="src-tauri/target/$target/release/bundle"
key="$HOME/.tauri/devkit.key"
export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}"

fail() { echo "$1" >&2; exit 1; }

[[ "$(git branch --show-current)" == "main" ]] || fail "Publish from the main branch."
git rev-parse -q --verify "refs/tags/$tag" >/dev/null || fail "No tag $tag. Run scripts/release.sh $version first."
# What ships must be exactly what was tagged; docs and scripts may have moved on.
shipped=(src src-tauri index.html pnpm-lock.yaml vite.config.ts)
git diff --quiet "$tag" -- "${shipped[@]}" || fail "App files differ from $tag."
[[ -z "$(git ls-files --others --exclude-standard -- "${shipped[@]}")" ]] || fail "Untracked app files."
[[ -f "$key" && -f "$key.password" ]] || fail "Signing key not found at $key"
gh release view "$tag" -R "$repo" >/dev/null 2>&1 && fail "Release $tag already exists."

pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
(cd src-tauri && cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo test)

rm -rf "$bundle" # never upload a previous version's files
build() {
  # CI=true stops the DMG step from opening Finder windows.
  CI=true \
    TAURI_SIGNING_PRIVATE_KEY="$(cat "$key")" \
    TAURI_SIGNING_PRIVATE_KEY_PASSWORD="$(cat "$key.password")" \
    pnpm tauri build --target "$target" --bundles app
}
# The app and updater files come from Tauri. Its own DMG step mounts a temporary volume, and macOS
# sometimes refuses to unmount it ("Resource busy", e.g. a scanner holding it), so the DMG is made below.
build || { sleep 30; build; }

out="$(mktemp -d)"
trap 'rm -rf "$out"' EXIT
archive="devkit_${version}_aarch64.app.tar.gz"
cp "$bundle/macos/devkit.app.tar.gz" "$out/$archive"
cp "$bundle/macos/devkit.app.tar.gz.sig" "$out/$archive.sig"
# makehybrid writes the image without mounting it; UDZO compresses it.
stage="$(mktemp -d)"
cp -R "$bundle/macos/devkit.app" "$stage/"
ln -s /Applications "$stage/Applications"
hdiutil makehybrid -hfs -default-volume-name devkit -o "$stage.dmg" "$stage" >/dev/null
hdiutil convert "$stage.dmg" -format UDZO -o "$out/devkit_${version}_aarch64.dmg" >/dev/null
rm -rf "$stage" "$stage.dmg"

jq -n --arg version "$version" \
  --arg date "$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
  --arg url "https://github.com/$repo/releases/download/$tag/$archive" \
  --rawfile signature "$out/$archive.sig" \
  '{signature: $signature, url: $url} as $mac
   | {version: $version, notes: "", pub_date: $date,
      platforms: {"darwin-aarch64": $mac, "darwin-aarch64-app": $mac}}' >"$out/latest.json"

git push origin main "$tag"
gh release create "$tag" -R "$repo" --verify-tag --title "devkit $tag" --generate-notes "$out"/*
