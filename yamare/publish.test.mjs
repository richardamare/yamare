import * as NodeAssert from "node:assert/strict";
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeTest from "node:test";

import { makeMacRelease } from "./mac-release.mjs";
import { collectAssets, publishDraft } from "./publish.mjs";

const version = "2.7.4";
const commit = "a".repeat(40);
async function fixture(t) {
  const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "yamare-publish-"));
  t.after(() => NodeFS.rmSync(root, { force: true, recursive: true }));
  const directory = NodePath.join(root, "public");
  for (const ext of ["dmg", "zip", "zip.blockmap"]) {
    NodeFS.writeFileSync(NodePath.join(root, `Yamare-${version}-arm64.${ext}`), ext);
  }
  await makeMacRelease(version, root, directory);
  for (const ext of [
    "darwin-arm64.tar.gz",
    "linux-x64.tar.gz",
    "linux-arm64.tar.gz",
    "win32-x64.zip",
  ]) {
    const name = `t3-${version}-${ext}`;
    NodeFS.writeFileSync(NodePath.join(directory, name), ext);
    if (ext.startsWith("darwin")) {
      const digest = NodeCrypto.createHash("sha256").update(ext).digest("hex");
      NodeFS.appendFileSync(NodePath.join(directory, "SHA256SUMS"), `${digest}  ${name}\n`);
    }
  }
  return directory;
}
NodeTest.test("only accepts complete signed inputs and known companion archives", async (t) => {
  const dir = await fixture(t);
  const file = NodePath.join(dir, "private.p8");
  NodeFS.writeFileSync(file, "no upload");
  await NodeAssert.rejects(collectAssets(version, dir), /unexpected/);
  NodeFS.unlinkSync(file);
  await NodeAssert.rejects(collectAssets("1.2.3-beta", dir), /stable/);
  NodeFS.appendFileSync(NodePath.join(dir, "latest-mac.yml"), "tampered");
  await NodeAssert.rejects(collectAssets(version, dir), /failed verification/);
});
NodeTest.test(
  "requires every remote digest, retries only a matching draft and checks master again",
  async (t) => {
    const directory = await fixture(t);
    const assets = await collectAssets(version, directory);
    NodeAssert.equal(assets.length, 9);
    NodeAssert.equal(
      NodeFS.readFileSync(NodePath.join(directory, "SHA256SUMS"), "utf8").trim().split("\n").length,
      8,
    );
    const input = { version, commit, assets };
    let draft;
    let head = commit;
    const uploads = [];
    const remote = {
      head: () => head,
      releases: () => (draft ? [draft] : []),
      create: (data) => (draft = { id: 4, ...data, assets: [] }),
      read: () => draft,
      upload: (_tag, paths) => uploads.push(paths.length),
      publish: (id) => {
        NodeAssert.equal(id, 4);
        draft.draft = false;
        return draft;
      },
    };
    NodeAssert.throws(() => publishDraft(input, remote), /incomplete/);
    draft.assets = assets.map(({ name, digest, size }) => ({
      name,
      digest,
      size,
      state: "uploaded",
    }));
    draft.assets[3].digest = "sha256:wrong";
    NodeAssert.throws(() => publishDraft(input, remote), /digest/);
    NodeAssert.deepEqual(uploads, [9, 1]);
    draft.assets[3].digest = assets[3].digest;
    NodeAssert.throws(
      () =>
        publishDraft(input, {
          ...remote,
          read: () => {
            head = "b".repeat(40);
            return draft;
          },
        }),
      /master moved/,
    );
    head = commit;
    NodeAssert.throws(
      () =>
        publishDraft(input, { ...remote, releases: () => [{ ...draft, body: "my manual draft" }] }),
      /unrelated/,
    );
    NodeAssert.equal(publishDraft(input, remote).draft, false);
    NodeAssert.throws(() => publishDraft(input, remote), /published/);
    NodeAssert.deepEqual(uploads, [9, 1]);
  },
);
