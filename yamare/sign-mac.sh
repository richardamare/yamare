#!/usr/bin/env bash
# Runs only on the approved macOS runner. Never print certificates, environment values or signing logs.
set -euo pipefail
set +x
for key in CSC_LINK CSC_KEY_PASSWORD APPLE_API_KEY APPLE_API_KEY_ID APPLE_API_ISSUER; do
  if [[ -z "${!key:-}" ]]; then
    echo "::error::Set $key in the macos-release environment."
    exit 1
  fi
done
[[ "$APPLE_API_KEY_ID" =~ ^[A-Za-z0-9]+$ ]]
version="$(node yamare/version.mjs current)"
[[ "$version" = "${VERSION:?missing version}" ]]
umask 077
keys="$(mktemp -d "$RUNNER_TEMP/yamare-keys.XXXXXXXX")"
trap 'rm -rf "$keys"' EXIT
file="$keys/AuthKey_$APPLE_API_KEY_ID.p8"
printf '%s\n' "$APPLE_API_KEY" > "$file"
export APPLE_API_KEY="$file"
vp run dist:desktop:artifact --platform mac --arch arm64 --target dmg --build-version "$version" --skip-build --signed
unset CSC_LINK CSC_KEY_PASSWORD
dmg="release/Yamare-$version-arm64.dmg"
zip="release/Yamare-$version-arm64.zip"
test -s "$dmg" && test -s "$zip"
xcrun notarytool submit "$dmg" --key "$file" --key-id "$APPLE_API_KEY_ID" \
  --issuer "$APPLE_API_ISSUER" --wait --timeout 30m --output-format json > "$keys/result.json"
jq -e '.status == "Accepted"' "$keys/result.json" >/dev/null
xcrun stapler staple "$dmg"
xcrun stapler validate "$dmg"
ditto -x -k "$zip" "$keys/check"
app="$keys/check/Yamare.app"
codesign --verify --deep --strict --verbose=2 "$app"
codesign -dv --verbose=4 "$app" 2>&1 | grep -E '^Authority=Developer ID Application:'
codesign -dv --verbose=4 "$app" 2>&1 | grep -E '^Identifier=io\.github\.richardamare\.yamare$'
xcrun stapler validate "$app"
spctl --assess --type execute --verbose=2 "$app"
feed="$app/Contents/Resources/app-update.yml"
grep -Fx 'provider: github' "$feed"
grep -Fx 'owner: richardamare' "$feed"
grep -Fx 'repo: yamare' "$feed"
node yamare/mac-release.mjs
