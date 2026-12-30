import { expect, it } from "vite-plus/test";
import { renderLoopbackAuthorizationCompleteHtml } from "./cliAuthHtml.ts";

it.each([
  ["latest", "Yamare"],
  ["preview", "Yamare (Preview)"],
  ["nightly", "Yamare (Nightly)"],
  ["dev", "Yamare (Dev)"],
] as const)("shows the correct %s build after browser sign-in", (channel, brand) => {
  const html = renderLoopbackAuthorizationCompleteHtml(channel);
  expect(html).toContain(`data-stage="${channel}"`);
  expect(html).toContain(`<p class="brand">${brand}</p>`);
  expect(html).not.toContain("T3 Code");
});
