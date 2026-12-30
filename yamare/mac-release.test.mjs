import * as NodeAssert from "node:assert/strict";
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeTest from "node:test";

import { makeMacRelease } from "./mac-release.mjs";

NodeTest.test("only publish complete, allowlisted macOS assets with final checksums", async (t) => {
  const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "yamare-release-"));
  t.after(() => NodeFS.rmSync(root, { force: true, recursive: true }));
  const dest = NodePath.join(root, "dist");
  const zip = "Yamare-2.7.4-arm64.zip";
  const dmg = "Yamare-2.7.4-arm64.dmg";
  const blockmap = zip + ".blockmap";
  for (const file of [zip, dmg, "private.p8", "builder-debug.yml", dmg + ".blockmap"]) {
    NodeFS.writeFileSync(NodePath.join(root, file), "signed-" + file);
  }
  await NodeAssert.rejects(makeMacRelease("2.7.4-preview.20261230.1", root, dest), /stable/);
  await NodeAssert.rejects(makeMacRelease("2.7.4", root, dest), /blockmap/);
  NodeFS.writeFileSync(NodePath.join(root, blockmap), "zip metadata");
  await makeMacRelease("2.7.4", root, dest);
  const feed = "latest-mac.yml";
  NodeAssert.deepEqual(
    NodeFS.readdirSync(dest).sort(),
    [zip, dmg, blockmap, feed, "SHA256SUMS"].sort(),
  );
  const read = (file) => NodeFS.readFileSync(NodePath.join(dest, file), "utf8");
  const metadata = JSON.parse(read(feed));
  NodeAssert.equal(metadata.version, "2.7.4");
  NodeAssert.equal(metadata.path, zip);
  NodeAssert.ok(Number.isInteger(metadata.t3code.databaseMigration));
  NodeAssert.ok(metadata.t3code.databaseMigration > 0);
  NodeAssert.equal(
    metadata.sha512,
    NodeCrypto.createHash("sha512").update(read(zip)).digest("base64"),
  );
  NodeAssert.deepEqual(metadata.files, [
    { url: zip, sha512: metadata.sha512, size: read(zip).length },
  ]);
  NodeAssert.deepEqual(
    read("SHA256SUMS").trimEnd().split("\n"),
    [dmg, zip, blockmap, feed].map(
      (file) => NodeCrypto.createHash("sha256").update(read(file)).digest("hex") + "  " + file,
    ),
  );
  await NodeAssert.rejects(makeMacRelease("2.7.4", root, dest), /EEXIST/);
});
