import * as NodeAssert from "node:assert/strict";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeTest from "node:test";

import { checkBundle } from "./check-bundle.mjs";

NodeTest.test("checks compiled app code and permits offline link parsing and source maps", (t) => {
  const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "yamare-bundle-"));
  t.after(() => NodeFS.rmSync(root, { recursive: true, force: true }));
  const desktop = NodePath.join(root, "apps/desktop/dist-electron");
  const client = NodePath.join(root, "apps/server/dist/client/assets");
  for (const dir of [desktop, client]) NodeFS.mkdirSync(dir, { recursive: true });
  NodeFS.writeFileSync(NodePath.join(desktop, "boot.cjs"), "https://app.t3.codes");
  NodeFS.writeFileSync(NodePath.join(client, "old.js.map"), "Vercel AI Gateway");
  NodeAssert.equal(checkBundle(root), 1);
  const file = NodePath.join(client, "lazy.js");
  for (const value of ["Vercel AI Gateway", "https://t3.chat/settings/subscription"]) {
    NodeFS.writeFileSync(file, value);
    NodeAssert.throws(() => checkBundle(root), /Removed service .*lazy\.js/);
  }
});
