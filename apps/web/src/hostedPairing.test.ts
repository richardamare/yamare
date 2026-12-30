import { describe, expect, it } from "vite-plus/test";

import {
  configuredHostedAppUrl,
  isHostedStaticApp,
  hasHostedPairingRequest,
  readHostedPairingRequest,
} from "./hostedPairing";

describe("hostedPairing", () => {
  it("only identifies an explicitly configured origin as a hosted client", () => {
    expect(configuredHostedAppUrl()).toBe("yamare://app");
    expect(isHostedStaticApp(new URL("http://127.0.0.1:3773/"))).toBe(false);
    expect(isHostedStaticApp(new URL("https://app.t3.codes/"))).toBe(false);
  });

  it("reads hosted pairing host and query token parameters", () => {
    const url = new URL("https://app.t3.codes/pair?host=100.64.1.2:3773&token=ABCD1234");

    expect(readHostedPairingRequest(url)).toEqual({
      host: "100.64.1.2:3773",
      token: "ABCD1234",
      label: "",
    });
    expect(hasHostedPairingRequest(url)).toBe(true);
  });
});
