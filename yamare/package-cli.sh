#!/usr/bin/env bash
# Package the same web client and server for hosts reached over SSH. Run on a native runner.
set -euo pipefail
version="${VERSION:?missing build version}"
test "$(node -p "require('./apps/server/package.json').version")" = "$version"
platform="$(node -p process.platform)"
arch="$(node -p process.arch)"
key="$platform-$arch"
monitor=t3-resource-monitor
extension=tar.gz
case "$key" in
  darwin-arm64) target=aarch64-apple-darwin; build=mac ;;
  linux-x64) target=x86_64-unknown-linux-gnu; build=linux ;;
  linux-arm64) target=aarch64-unknown-linux-gnu; build=linux ;;
  win32-x64) target=x86_64-pc-windows-msvc; build=win; monitor+=.exe; extension=zip ;;
  *) echo "Unsupported native CLI runner $key" >&2; exit 1 ;;
esac
test -s apps/server/dist/client/.vite/manifest.json
node scripts/apply-web-brand-assets.ts production apps/server/dist/client
cargo build --locked --release --manifest-path native/resource-monitor/Cargo.toml --target "$target"
resources=release-cli/resources
mkdir -p "$resources/$key"
cp "native/resource-monitor/target/$target/release/$monitor" "$resources/$key/"
node apps/server/scripts/cli.ts build-exe
node scripts/build-cli-archive.ts --platform "$build" --arch "$arch" --version "$version" \
  --resource-monitor-dir "$resources" --output-dir release-cli
archive="release-cli/t3-$version-$key.$extension"
test -s "$archive"
node scripts/smoke-cli-archive.ts --archive "$archive" --expect-version "$version"
