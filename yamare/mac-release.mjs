import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { verifyVersions } from "./version.mjs";

async function digest(path, algorithm, encoding) {
  const hasher = NodeCrypto.createHash(algorithm);
  for await (const chunk of NodeFS.createReadStream(path)) hasher.update(chunk);
  return hasher.digest(encoding);
}

// Stapling changes the DMG. Recompute the public checksums afterwards. Squirrel uses the
// notarized ZIP alone, so the updater feed never refers to the pre-stapling DMG or its blockmap.
export async function makeMacRelease(version, from, dest) {
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) {
    throw new Error("Only stable Yamare versions may be published");
  }
  const base = `Yamare-${version}-arm64`;
  const zip = `${base}.zip`;
  const artifacts = [`${base}.dmg`, zip, `${zip}.blockmap`];
  for (const artifact of artifacts) {
    const stat = NodeFS.lstatSync(NodePath.join(from, artifact));
    if (!stat.isFile() || !stat.size) throw new Error(`Invalid macOS release asset ${artifact}`);
  }
  NodeFS.mkdirSync(dest);
  for (const artifact of artifacts) {
    NodeFS.copyFileSync(NodePath.join(from, artifact), NodePath.join(dest, artifact));
  }
  const archive = NodePath.join(dest, zip);
  const sha512 = await digest(archive, "sha512", "base64");
  // Remote hosts check the same published version as the desktop. Preserve the migration
  // watermark understood by the compatibility RPC for clients changing release tracks.
  const migrations = NodeFS.readdirSync(
    new URL("../apps/server/src/persistence/Migrations/", import.meta.url),
  ).flatMap((name) => {
    const number = /^(\d+)_\w+\.ts$/.exec(name)?.[1];
    return number === undefined ? [] : [Number(number)];
  });
  if (!migrations.length) throw new Error("Missing server migration metadata");
  const metadata = {
    version,
    t3code: { databaseMigration: Math.max(...migrations) },
    files: [{ url: zip, sha512, size: NodeFS.statSync(archive).size }],
    path: zip,
    sha512,
    releaseDate: new Date().toISOString(),
  };
  // JSON is a YAML 1.2 document. Use only scalar values understood by electron-updater.
  const feed = "latest-mac.yml";
  NodeFS.writeFileSync(NodePath.join(dest, feed), JSON.stringify(metadata, null, 2) + "\n");
  const lines = [];
  for (const artifact of [...artifacts, feed]) {
    const hash = await digest(NodePath.join(dest, artifact), "sha256", "hex");
    lines.push(`${hash}  ${artifact}`);
  }
  NodeFS.writeFileSync(NodePath.join(dest, "SHA256SUMS"), lines.join("\n") + "\n");
}

if (import.meta.main) {
  await makeMacRelease(verifyVersions().version, "release", "publish-mac");
}
