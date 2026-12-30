#!/usr/bin/env bash
set -euo pipefail

tests=(
  apps/desktop/src/app/DesktopCliCommand.test.ts
  apps/desktop/src/app/DesktopCliShim.test.ts
  apps/desktop/src/wsl/DesktopWslEnvironment.test.ts
  apps/desktop/src/app/DesktopEnvironment.test.ts
  apps/desktop/src/app/DesktopEarlyElectronStartup.test.ts
  apps/server/src/os-jank.test.ts
  apps/desktop/src/app/DesktopUserData.test.ts
  apps/desktop/src/app/DesktopConnectionCatalogStore.test.ts
  apps/desktop/src/updates/
  apps/server/src/telemetry/AnalyticsService.test.ts
  apps/server/src/cloud/bootService.test.ts
  apps/server/src/cloud/servicePreflight.test.ts
  apps/server/src/cloud/npmRelease.test.ts
  apps/web/src/versionSkew.test.ts
  apps/server/src/cli/update.test.ts
  packages/shared/src/desktopAppControl.test.ts
  apps/server/src/triage/
  apps/server/src/auth/RpcAuthorization.test.ts
  apps/server/src/persistence/YamareMigrations.test.ts
  apps/server/src/project/ProjectContextTurns.test.ts
  apps/server/src/project/ProjectSpaces.test.ts
  apps/server/src/project/ManagedProjectFolders.test.ts
  apps/server/src/project/ProjectSetupScriptRunner.test.ts
  apps/server/src/project/AgentSessionScanner.test.ts
  packages/client-runtime/src/threadRowLayout.test.ts
  packages/client-runtime/src/yamare/
  packages/shared/src/sidebarRowLayout.test.ts
  apps/web/src/yamare/compactComposer.test.ts
  apps/web/src/yamare/botThreads.test.ts
  apps/web/src/lib/bootError.test.ts
  apps/web/src/components/desktopUpdate.logic.test.ts
  packages/shared/src/cliRelease.test.ts
  packages/shared/src/threadLinks.test.ts
  packages/shared/src/promptLinks.test.ts
  packages/shared/src/providerAuthReturnUrl.test.ts
  packages/client-runtime/src/environmentAccess.test.ts
  packages/client-runtime/src/threadReference.test.ts
  apps/server/src/auth/McpOAuth.test.ts
  apps/web/src/hostedPairing.test.ts
  scripts/build-desktop-artifact.test.ts
  scripts/build-cli-archive.test.ts
  scripts/check-changed.test.ts
)
vp test run --maxWorkers=2 "${tests[@]}"
