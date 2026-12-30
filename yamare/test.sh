#!/usr/bin/env bash
set -euo pipefail

tests=(
  apps/desktop/src/app/DesktopEnvironment.test.ts
  apps/desktop/src/app/DesktopUserData.test.ts
  apps/desktop/src/updates/
  apps/server/src/telemetry/AnalyticsService.test.ts
  apps/server/src/triage/
  apps/web/src/lib/bootError.test.ts
  apps/web/src/components/desktopUpdate.logic.test.ts
  packages/shared/src/cliRelease.test.ts
  scripts/build-desktop-artifact.test.ts
  scripts/check-changed.test.ts
)
# Include every project and worker test added under the product-specific directories.
while IFS= read -r -d '' file; do
  tests+=("$file")
done < <(git ls-files -z -- '*/**/yamare/**/*.test.ts' '*/**/projectSpace/*.test.ts' '*/**/ProjectSpace*.test.ts')
vp test run --maxWorkers=2 "${tests[@]}"
