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
if [[ "${RUNNER_ENVIRONMENT:-}" != github-hosted || "${GITHUB_REPOSITORY:-}" != richardamare/yamare || "${GITHUB_REF:-}" != refs/heads/master ]]; then
  echo "Use the protected macos-release job on master." >&2
  exit 1
fi
version="$(node yamare/version.mjs current)"
[[ "$version" = "${VERSION:?missing version}" ]]
umask 077
keys="$(mktemp -d "$RUNNER_TEMP/yamare-keys.XXXXXXXX")"
keychain="$keys/cli.keychain-db"
cleanup_signing_material() {
  if [[ -f "$keychain" ]]; then security delete-keychain "$keychain" || true; fi
  rm -rf "$keys"
}
trap cleanup_signing_material EXIT
file="$keys/AuthKey_$APPLE_API_KEY_ID.p8"
printf '%s\n' "$APPLE_API_KEY" > "$file"
export APPLE_API_KEY="$file"
vp run dist:desktop:artifact --platform mac --arch arm64 --target dmg --build-version "$version" --skip-build --signed
# The CLI was already packaged and smoke-tested in a step without signing credentials.
# Import a separate temporary identity. electron-builder cleans up its own keychain on exit.
password="$(openssl rand -hex 24)"
echo "::add-mask::$password"
printf '%s' "$CSC_LINK" | base64 --decode > "$keys/developer.p12"
security create-keychain -p "$password" "$keychain"
security set-keychain-settings -lut 7200 "$keychain"
security unlock-keychain -p "$password" "$keychain"
security import "$keys/developer.p12" -k "$keychain" -P "$CSC_KEY_PASSWORD" -T /usr/bin/codesign >/dev/null
unset CSC_LINK CSC_KEY_PASSWORD
rm "$keys/developer.p12"
security set-key-partition-list -S apple-tool:,apple: -s -k "$password" "$keychain" >/dev/null
unset password
security list-keychains -d user -s "$keychain" "$HOME/Library/Keychains/login.keychain-db"
identity="$(security find-identity -v -p codesigning "$keychain" | awk '/"Developer ID Application: / {print $2}')"
[[ "$identity" =~ ^[0-9A-Fa-f]{40}$ ]]
stem="t3-$version-darwin-arm64"
archive="release-cli/$stem.tar.gz"
mkdir "$keys/stage"
tar -xzf "$archive" -C "$keys/stage"
cli="$keys/stage/$stem"
T3CODE_CLI_MAC_SIGN_IDENTITY="$identity" node scripts/build-cli-archive.ts sign-mac --directory "$cli"
codesign --verify --strict --verbose=2 "$cli/t3"
codesign -dv --verbose=4 "$cli/t3" 2>&1 | grep -E '^Authority=Developer ID Application:'
tar -czf "$archive" -C "$keys/stage" "$stem"
dmg="release/Yamare-$version-arm64.dmg"
zip="release/Yamare-$version-arm64.zip"
test -s "$dmg" && test -s "$zip"
xcrun notarytool submit "$dmg" --key "$file" --key-id "$APPLE_API_KEY_ID" \
  --issuer "$APPLE_API_ISSUER" --wait --timeout 30m --output-format json > "$keys/result.json"
jq -e '.status == "Accepted"' "$keys/result.json" >/dev/null
xcrun stapler staple "$dmg"
xcrun stapler validate "$dmg"
codesign --verify --strict "$dmg"
spctl --assess --type open --context context:primary-signature --verbose=2 "$dmg"
ditto -x -k "$zip" "$keys/check"
app="$keys/check/Yamare.app"
codesign --verify --deep --strict --verbose=2 "$app"
codesign -dv --verbose=4 "$app" 2>&1 | grep -E '^Authority=Developer ID Application:'
codesign -dv --verbose=4 "$app" 2>&1 | grep -E '^Identifier=io\.github\.richardamare\.yamare$'
codesign --display --entitlements - --xml "$app" > "$keys/entitlements.plist"
for capability in device.audio-input device.camera automation.apple-events cs.allow-jit; do
  test "$(/usr/libexec/PlistBuddy -c "Print :com.apple.security.$capability" "$keys/entitlements.plist")" = true
done
xcrun stapler validate "$app"
spctl --assess --type execute --verbose=2 "$app"
feed="$app/Contents/Resources/app-update.yml"
grep -Fx 'provider: github' "$feed"
grep -Fx 'owner: richardamare' "$feed"
grep -Fx 'repo: yamare' "$feed"
node yamare/mac-release.mjs
cp "$archive" publish-mac/
(cd publish-mac && shasum -a 256 "$stem.tar.gz" >> SHA256SUMS)
