// Adapted from krl-gr/upcomputer under MIT. See third-party-licenses/upcomputer.txt.
import { describe, expect, it } from "vite-plus/test";
import {
  createCompactPromptFit,
  isComposerCompact,
  type CompactComposerInput,
} from "./compactComposer";

const idle: CompactComposerInput = {
  isBotChat: true,
  enabled: true,
  hasMultilinePrompt: false,
  hasLongPrompt: false,
  hasAttachments: false,
  hasPendingRequest: false,
  hasExpandedChrome: false,
};

describe("isComposerCompact", () => {
  it("compacts a bot chat's composer whose content fits one row", () => {
    expect(isComposerCompact(idle)).toBe(true);
  });

  it.each([
    ["the chat is an ordinary thread", { isBotChat: false }],
    ["the device uses the mobile composer", { enabled: false }],
    ["the prompt runs past one line", { hasMultilinePrompt: true }],
    ["the prompt reaches the row's fade", { hasLongPrompt: true }],
    ["the draft has attachments", { hasAttachments: true }],
    ["an approval or question waits", { hasPendingRequest: true }],
    ["its controls, a menu, drag or error are up", { hasExpandedChrome: true }],
  ])("stays full when %s", (_reason, override) => {
    expect(isComposerCompact({ ...idle, ...override })).toBe(false);
  });
});

describe("createCompactPromptFit", () => {
  // The full line is 760px; the compact row's line, up to its fade, 700px.
  const full = { compact: false, fullLineWidth: 760, compactLineWidth: 0 };
  const compact = { compact: true, fullLineWidth: 760, compactLineWidth: 700 };

  it("goes full when the line reaches the fade, and stays full with the same text", () => {
    const fits = createCompactPromptFit();
    expect(fits({ ...compact, textWidth: 700 })).toBe(false);
    expect(fits({ ...compact, textWidth: 730 })).toBe(true);
    expect(fits({ ...full, textWidth: 730 })).toBe(true);
    expect(fits({ ...full, textWidth: 700 })).toBe(false);
  });

  it("keeps the limit through a resize while full", () => {
    const fits = createCompactPromptFit();
    fits({ ...compact, textWidth: 0 });
    expect(fits({ ...full, fullLineWidth: 560, textWidth: 510 })).toBe(true);
    expect(fits({ ...full, fullLineWidth: 560, textWidth: 490 })).toBe(false);
  });

  it("leaves the full form alone until it has been compact", () => {
    expect(createCompactPromptFit()({ ...full, textWidth: 750 })).toBe(false);
  });
});
