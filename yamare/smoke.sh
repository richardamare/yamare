#!/usr/bin/env bash
set -euo pipefail
tmp="$(mktemp -d "${TMPDIR:-/tmp}/yamare-smoke.XXXXXXXX")"
mounted=false
cleanup() {
  if [ "$mounted" = true ]; then
    hdiutil detach "$tmp/mount" >/dev/null || hdiutil detach "$tmp/mount" -force >/dev/null || return 1
  fi
  rm -rf "$tmp"
}
trap cleanup EXIT
check=(node scripts/smoke-desktop-app.ts --empty --projects --artifacts-dir "${YAMARE_SMOKE_DIR:-$tmp/artifacts}")
if [ -n "${VERSION:-}" ]; then check+=(--expected-version "$VERSION"); fi
case "${1:?expected mac, linux or win}" in
  mac)
    hdiutil attach -nobrowse -readonly -mountpoint "$tmp/mount" release/*.dmg >/dev/null
    mounted=true
    app="$tmp/mount/Yamare.app"
    info="$app/Contents/Info.plist"
    test "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$info")" = io.github.richardamare.yamare
    test "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleExecutable' "$info")" = Yamare
    test "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleURLTypes:0:CFBundleURLSchemes:0' "$info")" = yamare
    if [ -n "${VERSION:-}" ]; then
      test "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$info")" = "$VERSION"
    fi
    if [[ "${VERSION:-}" == *-preview.* ]]; then
      test ! -f "$app/Contents/Resources/app-update.yml"
    fi
    "${check[@]}" --executable "$app/Contents/MacOS/Yamare" ;;
  linux)
    images=("$PWD"/release/*.AppImage)
    chmod +x "${images[0]}"
    (cd "$tmp" && "${images[0]}" --appimage-extract >/dev/null)
    xvfb-run -a "${check[@]}" --no-sandbox --executable "$tmp/squashfs-root/yamare" ;;
  win)
    # The disposable runner is the only place we silently run an installer.
    test "${GITHUB_ACTIONS:-}" = true
    export YAMARE_INSTALL_TARGET
    YAMARE_INSTALL_TARGET="$(cygpath -w "$tmp/installed")"
    # shellcheck disable=SC2016 # The script uses PowerShell variables.
    pwsh -NoProfile -NonInteractive -Command '
      $installer = Get-Item release/*.exe
      $result = Start-Process -FilePath $installer.FullName -ArgumentList "/S", "/D=$env:YAMARE_INSTALL_TARGET" -Wait -PassThru
      exit $result.ExitCode'
    "${check[@]}" --executable "$tmp/installed/Yamare.exe" ;;
  *) exit 2 ;;
esac
