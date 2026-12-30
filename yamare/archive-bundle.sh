#!/usr/bin/env bash
set -euo pipefail

node yamare/check-bundle.mjs

# The native-dependency audit needs the server's .mjs.map files even on release builds.
tar -cf "${1:?expected destination .tar}" \
  --exclude='apps/desktop/dist-electron/*.map' \
  --exclude='apps/server/dist/client/*.map' \
  apps/desktop/dist-electron apps/server/dist
tar -tf "$1" | awk '
  /^apps\/server\/dist\/[^\/]+\.mjs\.map$/ { maps++ }
  /^apps\/server\/dist\/client\/index.html$/ { page++ }
  /^apps\/desktop\/dist-electron\/boot.cjs$/ { main++ }
  END {
    if (!maps || !page || !main) {
      print "Missing server maps, HTML entry or Electron boot module in the desktop bundle" > "/dev/stderr"
      exit 1
    }
    print "Verified desktop bundle with " maps " server source maps."
  }'
