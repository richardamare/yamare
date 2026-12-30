import * as NodeAssert from "node:assert/strict";
import * as NodeTest from "node:test";

import { bump, mapVersion, parseTag, verifyVersions } from "./version.mjs";

const from = "v0.1.19-nightly.20261229.6992";
NodeTest.test("Yamare advances by change type independently of upstream numbers", () => {
  for (const [to, expected] of [
    [from, "4.6.23"],
    ["v0.1.19-nightly.20261229.7012", "4.6.24"],
    ["v0.1.19-nightly.20261230.1", "4.6.24"],
    ["v0.1.45-nightly.20261230.2", "4.6.24"],
    ["v0.5.0-nightly.20261230.3", "4.7.0"],
    ["v1.0.0-nightly.20261230.4", "5.0.0"],
  ]) {
    NodeAssert.equal(mapVersion("4.6.23", from, to), expected);
  }
  NodeAssert.equal(bump("0.12.8", "minor"), "0.13.0");
  NodeAssert.throws(() => bump("01.0.0", "patch"));
  NodeAssert.throws(() => bump("1.2.3", "preview"));
  NodeAssert.throws(() => mapVersion("1.2.3", from, "v0.1.19-nightly.20261228.9999"));
});

NodeTest.test("only exact, calendar-valid nightly tags are accepted", () => {
  for (const tag of [
    "main",
    "v0.1.19",
    "v0.1.19-preview.20261230.1",
    "v0.1.19-nightly.20260229.1",
    "v0.1.19-nightly.20261230.01",
    "v0.1.19-nightly.20261230.1^0",
    "v0.1.19-nightly.20261230.9999999999999999999",
  ])
    NodeAssert.throws(() => parseTag(tag));
});

NodeTest.test("desktop, web, contracts and backend report the same Yamare version", () => {
  verifyVersions();
});
