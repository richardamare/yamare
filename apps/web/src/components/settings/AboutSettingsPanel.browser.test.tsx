import type { DesktopBridge, DesktopUpdateState } from "@t3tools/contracts/ipc";
import { expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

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
  const writePath = vi.fn(async (): Promise<never> => {
    throw new Error("A foreign t3 must stay in place");
  });
  using _bridge = stubGlobal("desktopBridge", {
    cliCommand: {
      getState: async () => ({
        installedPath: null,
        supported: true,
        onPath: false,
        shadowedBy: "/opt/tools/bin/t3",
        launcherPath: "/Users/Example Account/.yamare/bin/t3",
      }),
      install: writePath,
      uninstall: writePath,
      addToPath: writePath,
    },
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
  await expect
    .element(screen.getByText(/existing t3 command at \/opt\/tools\/bin\/t3/))
    .toBeVisible();
  expect(screen.container.textContent).not.toContain("Mobile app");
  expect(screen.container.textContent).not.toContain("Remove it");
  await expect
    .element(screen.getByRole("button", { name: /^(Install|Remove|Add to PATH)$/ }))
    .not.toBeInTheDocument();
  using clipboard = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
  await userEvent.click(screen.getByRole("button", { name: "Copy command" }));
  expect(clipboard).toHaveBeenCalledWith("'/Users/Example Account/.yamare/bin/t3'");
  expect(writePath).not.toHaveBeenCalled();
  expect.soft(screen.container.textContent).toContain(upToDateNightly.currentVersion);
  expect.soft(screen.container.textContent).not.toContain("still runs Stable");
  await act(() => publish({ ...upToDateNightly, channel: "latest", currentVersion: "0.1.0" }));
  await expect.element(screen.getByRole("button", { name: "Copy version 0.1.0" })).toBeVisible();
  await expect
    .element(screen.getByRole("combobox", { name: "Update track" }))
    .not.toBeInTheDocument();
});
