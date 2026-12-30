import { YAMARE } from "@t3tools/shared/yamare";
import { rawAsset } from "../rawAsset.ts";

export type LoopbackAuthorizationStage = "dev" | "nightly" | "preview" | "latest";

declare const __T3CODE_BUILD_CHANNEL__: LoopbackAuthorizationStage | undefined;

function resolveLoopbackAuthorizationStage(): LoopbackAuthorizationStage {
  return typeof __T3CODE_BUILD_CHANNEL__ === "undefined" ? "dev" : __T3CODE_BUILD_CHANNEL__;
}

const template = rawAsset("cloud/cliAuth.raw.html");

const stageBrands = {
  dev: `${YAMARE.name} (Dev)`,
  nightly: `${YAMARE.name} (Nightly)`,
  preview: `${YAMARE.name} (Preview)`,
  latest: YAMARE.name,
} as const satisfies Record<LoopbackAuthorizationStage, string>;

export function renderLoopbackAuthorizationCompleteHtml(
  stage: LoopbackAuthorizationStage = resolveLoopbackAuthorizationStage(),
): string {
  const stageBrand = stageBrands[stage];

  return template.replaceAll("__stage__", stage).replace("__brand__", stageBrand);
}
