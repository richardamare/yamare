#!/usr/bin/env bash
# Build the committed checkout without editing its manifests or loading release credentials.
set -euo pipefail

yamare_check_preview() {
  local app="$1" info="$1/Contents/Info.plist" version signature
  [[ -d "$app" && ! -L "$app" && -x "$app/Contents/MacOS/Yamare" ]] || return 1
  [[ ! -e "$app/Contents/Resources/app-update.yml" ]] || return 1
  [[ "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$info")" = io.github.richardamare.yamare ]] || return 1
  version="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$info")" || return 1
  [[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+-preview\.[0-9]{8}\.[0-9]+$ ]] || return 1
  [[ -z "${2:-}" || "$version" = "${2:-}" ]] || return 1
  signature="$(codesign -dv --verbose=2 "$app" 2>&1)" || return 1
  [[ "$signature" == *"Signature=adhoc"* ]] || return 1
  codesign --verify --deep --strict "$app"
}

yamare_check_destination() {
  local target="$1"
  if [[ -e /Applications/Yamare.app || -L /Applications/Yamare.app ]]; then
    echo "Found /Applications/Yamare.app. Use the build-only command to avoid a second install." >&2
    return 1
  fi
  if pgrep -x Yamare >/dev/null; then
    echo "Quit Yamare before installing a preview." >&2
    return 1
  fi
  if [[ -e "$target" || -L "$target" ]] && ! yamare_check_preview "$target"; then
    echo "Refusing to replace $target. Only a verified ad hoc Yamare preview can be updated." >&2
    return 1
  fi
}

yamare_install_preview() (
  local directory="$1" version="$2" target="$HOME/Applications/Yamare.app" stage
  mkdir -p "$HOME/Applications"
  yamare_check_destination "$target"
  stage="$(mktemp -d "$HOME/Applications/.yamare-install.XXXXXXXX")"
  # shellcheck disable=SC2329 # Invoked by the EXIT trap below.
  cleanup_stage() {
    if [[ -e "$stage/previous.app" ]]; then
      if [[ ! -e "$target" && ! -L "$target" ]]; then
        mv "$stage/previous.app" "$target" || return 1
      else
        echo "Previous app preserved at $stage/previous.app" >&2
        return 1
      fi
    fi
    rm -rf "$stage"
  }
  trap cleanup_stage EXIT
  ditto -x -k "$directory/Yamare-$version-arm64.zip" "$stage"
  yamare_check_preview "$stage/Yamare.app" "$version"
  yamare_check_destination "$target"
  if [[ -d "$target" ]]; then
    ditto -c -k --sequesterRsrc --keepParent "$target" "$directory/previous.zip"
    unzip -tq "$directory/previous.zip" >/dev/null
    yamare_check_destination "$target"
    mv "$target" "$stage/previous.app"
  fi
  # rename(2) fails if another nonempty app has appeared in the meantime.
  node -e 'require("node:fs").renameSync(process.argv[1], process.argv[2])' "$stage/Yamare.app" "$target"
  yamare_check_preview "$target" "$version"
  if [[ -d "$stage/previous.app" ]]; then rm -rf "$stage/previous.app"; fi
  echo "Installed $target"
)

yamare_preview_command() {
  env -i HOME="$HOME" USER="$USER" PATH="$PATH" LANG=en_US.UTF-8 \
    TMPDIR="${TMPDIR:-/tmp}" CSC_IDENTITY_AUTO_DISCOVERY=false "$@"
}

yamare_preview_main() (
  local root source scratch version output
  if [[ "${1:-}" = --help ]]; then
    echo "Usage: bash yamare/preview-mac.sh [--install]"
    echo "Build and test HEAD on Apple silicon. --install also updates ~/Applications/Yamare.app."
    exit 0
  fi
  if [[ $# -gt 1 || ( $# -eq 1 && "${1:-}" != --install ) ]]; then
    echo "Expected no arguments or --install. Use --help for usage." >&2
    exit 2
  fi
  [[ "$(uname -s)-$(uname -m)" = Darwin-arm64 ]] || { echo "An Apple silicon Mac is required." >&2; exit 1; }
  if [[ "${1:-}" = --install ]]; then yamare_check_destination "$HOME/Applications/Yamare.app"; fi
  root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
  source="$(git -C "$root" rev-parse --verify HEAD)"
  scratch="$(mktemp -d "${TMPDIR:-/tmp}/yamare-preview.XXXXXXXX")"
  trap 'rm -rf "$scratch"' EXIT
  echo "Building Yamare from committed source $source"
  git clone --quiet --local --no-checkout --no-tags "$root" "$scratch/src"
  cd "$scratch/src"
  git sparse-checkout set --no-cone '/*' '!/.repos/'
  git checkout --quiet --detach "$source"
  git remote set-url --push origin DISABLED
  yamare_preview_command node yamare/sync.mjs verify
  yamare_preview_command vp install --frozen-lockfile
  version="$(yamare_preview_command node yamare/version.mjs preview)"
  yamare_preview_command node scripts/update-release-package-versions.ts "$version"
  yamare_preview_command vp run build:desktop:bundle
  yamare_preview_command node yamare/check-bundle.mjs
  yamare_preview_command vp run dist:desktop:artifact --platform mac --arch arm64 \
    --target dmg --build-version "$version" --skip-build
  yamare_preview_command VERSION="$version" bash yamare/smoke.sh mac
  output="$root/release/preview/$version"
  mkdir -p "$root/release/preview"
  mkdir "$output"
  cp "release/Yamare-$version-arm64."{dmg,zip} "$output/"
  cd "$output"
  printf '%s\n' "$source" > SOURCE_REVISION
  shasum -a 256 ./*.dmg ./*.zip > SHA256SUMS
  echo "Verified local preview $output"
  if [[ "${1:-}" = --install ]]; then yamare_install_preview "$output" "$version"; fi
)

if [[ "${BASH_SOURCE[0]}" = "$0" ]]; then yamare_preview_main "$@"; fi
