import type { DesktopBridge, DesktopUpdateState } from "@t3tools/contracts/ipc";
import { expect, it } from "vite-plus/test";

import "~/index.css";
import { act, render, stubGlobal } from "../../../test/render";

const upToDateNightly: DesktopUpdateState = {
  enabled: true,
  status: "up-to-date",
  channel: "nightly",
  currentVersion: "0.1.18-nightly.20261226.6805",
  hostArch: "x64",
  appArch: "x64",
  runningUnderArm64Translation: false,
  availableVersion: null,
  downloadedVersion: null,
  releaseNotes: [],
  omittedReleaseCount: 0,
  downloadPercent: null,
  checkedAt: null,
  message: null,
  errorContext: null,
  canRetry: false,
};

// This build carries the Stable package version, as a custom frontend does.
it("offers a route back from Nightly and hides unpublished tracks on stable Yamare", async () => {
  let publish: (state: DesktopUpdateState) => void = () => {
    throw new Error("Missing update listener");
  };
  using _bridge = stubGlobal("desktopBridge", {
    getAppBranding: () => null,
    getLocalEnvironmentBootstraps: () => [],
    getLocalEnvironmentEnabled: () => false,
    getRelayTelemetryEnabled: () => false,
    getUpdateState: async () => upToDateNightly,
    onUpdateState: (listener) => {
      publish = listener;
      return () => {};
    },
  } satisfies Partial<DesktopBridge>);
  // The app decides whether it runs on desktop when its modules load.
  const { AboutSettingsPanel } = await import("./SettingsPanels");
  await using screen = await render(<AboutSettingsPanel />);

  await expect
    .element(screen.getByRole("combobox", { name: "Update track" }))
    .toHaveTextContent("Nightly");
  expect.soft(screen.container.textContent).toContain(upToDateNightly.currentVersion);
  expect.soft(screen.container.textContent).not.toContain("still runs Stable");
  await act(() => publish({ ...upToDateNightly, channel: "latest", currentVersion: "0.1.0" }));
  await expect.element(screen.getByRole("button", { name: "Copy version 0.1.0" })).toBeVisible();
  await expect
    .element(screen.getByRole("combobox", { name: "Update track" }))
    .not.toBeInTheDocument();
});
