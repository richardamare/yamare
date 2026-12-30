import { expect, it } from "vite-plus/test";
import {
  formatAppDisplayName,
  resolveServerBackedAppDisplayName,
  resolveWebAppStageLabel,
} from "./branding.logic";

it.each([
  ["0.1.1-preview.20261230.123", "Yamare (Preview)"],
  ["0.1.1-nightly.20261230.123", "Yamare (Nightly)"],
  ["0.1.1", "Yamare"],
])("keeps the correct title for %s before and after the server connects", (version, expected) => {
  const common = { hostedAppChannel: null, development: false };
  const stageLabel = resolveWebAppStageLabel({ ...common, version });
  const baseName = "Yamare";
  expect(formatAppDisplayName({ stageLabel, baseName })).toBe(expected);
  const fallbackStageLabel = resolveWebAppStageLabel(common);
  expect(
    resolveServerBackedAppDisplayName({
      baseName,
      fallbackDisplayName: baseName,
      fallbackStageLabel,
      primaryServerVersion: version,
    }),
  ).toBe(expected);
});
