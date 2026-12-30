import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

const repository = "richardamare/yamare";
const marker = "<!-- yamare-release-v1 -->";

async function sha256(path) {
  const hasher = NodeCrypto.createHash("sha256");
  for await (const chunk of NodeFS.createReadStream(path)) hasher.update(chunk);
  return hasher.digest("hex");
}

// The signed job provided the first five hashes. Merge only the three named companion archives.
export async function collectAssets(version, directory) {
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) {
    throw new Error("Expected a stable version");
  }
  const base = `Yamare-${version}-arm64`;
  const cli = `t3-${version}`;
  const signed = [
    `${base}.dmg`,
    `${base}.zip`,
    `${base}.zip.blockmap`,
    "latest-mac.yml",
    `${cli}-darwin-arm64.tar.gz`,
  ];
  const companions = [
    `${cli}-linux-x64.tar.gz`,
    `${cli}-linux-arm64.tar.gz`,
    `${cli}-win32-x64.zip`,
  ];
  const sums = "SHA256SUMS";
  const names = [...signed, ...companions, sums];
  const files = NodeFS.readdirSync(directory, { withFileTypes: true });
  if (
    files.length !== names.length ||
    files.some((entry) => !entry.isFile() || !names.includes(entry.name))
  ) {
    throw new Error("Incomplete or unexpected release files");
  }
  const assets = [];
  let manifest = "";
  for (const name of names) {
    const path = NodePath.join(directory, name);
    if (name === sums) NodeFS.writeFileSync(path, manifest);
    const size = NodeFS.statSync(path).size;
    if (!size) throw new Error(`Empty release file ${name}`);
    const hash = await sha256(path);
    manifest += `${hash}  ${name}\n`;
    assets.push({ name, size, path, digest: `sha256:${hash}` });
    if (
      assets.length === signed.length &&
      NodeFS.readFileSync(NodePath.join(directory, sums), "utf8") !== manifest
    ) {
      throw new Error("The files from the signed job failed verification");
    }
  }
  return assets;
}

function github() {
  const run = (args, input) =>
    NodeChildProcess.execFileSync("gh", args, {
      input,
      encoding: "utf8",
      maxBuffer: 16 * 1024 * 1024,
    });
  const api = (path, method, data) =>
    JSON.parse(
      run(
        [
          "api",
          `repos/${repository}/${path}`,
          ...(method ? ["--method", method, "--input", "-"] : []),
        ],
        data ? JSON.stringify(data) : undefined,
      ),
    );
  return {
    head: () => api("git/ref/heads/master").object.sha,
    releases: () =>
      JSON.parse(
        run(["api", `repos/${repository}/releases?per_page=100`, "--paginate", "--slurp"]),
      ).flat(),
    create: (info) => api("releases", "POST", info),
    read: (id) => api(`releases/${id}`),
    upload: (tag, files) =>
      run(["release", "upload", tag, "--repo", repository, "--clobber", ...files]),
    publish: (id) => api(`releases/${id}`, "PATCH", { draft: false, make_latest: "true" }),
  };
}

export function publishDraft({ version, commit, assets }, remote = github()) {
  const tag = `v${version}`;
  const verifyHead = () => {
    if (!/^[0-9a-f]{40}$/.test(commit) || remote.head() !== commit)
      throw new Error("master moved during the release");
  };
  const expected = new Map(assets.map((asset) => [asset.name, asset]));
  function verifyDraft(draft) {
    if (
      !draft.draft ||
      draft.target_commitish !== commit ||
      draft.tag_name !== tag ||
      !draft.body?.includes(marker) ||
      draft.assets.some((asset) => !expected.has(asset.name))
    ) {
      throw new Error("Refusing to overwrite an unrelated draft or a published release");
    }
  }
  verifyHead();
  const matches = remote.releases().filter((release) => release.tag_name === tag);
  if (matches.length > 1) throw new Error("Multiple drafts already exist");
  const draft =
    matches[0] ??
    remote.create({
      tag_name: tag,
      target_commitish: commit,
      draft: true,
      name: `Yamare ${version}`,
      body: `Yamare for Apple silicon. Open the notarized DMG and drag Yamare into Applications.\n\nThe CLI archives support remote environments. SHA256SUMS lists the downloads.\n\n${marker}`,
    });
  verifyDraft(draft);
  // A retry can resume our own unfinished draft, including a failed asset upload.
  const matchesFile = (asset) => {
    const file = expected.get(asset.name);
    return (
      file && asset.state === "uploaded" && asset.size === file.size && asset.digest === file.digest
    );
  };
  const ready = new Set(draft.assets.filter(matchesFile).map((asset) => asset.name));
  const pending = assets.filter(({ name }) => !ready.has(name)).map(({ path }) => path);
  if (pending.length) remote.upload(tag, pending);
  const updated = remote.read(draft.id);
  verifyDraft(updated);
  if (
    new Set(updated.assets.filter(matchesFile).map((asset) => asset.name)).size !== expected.size
  ) {
    throw new Error("The uploaded release is incomplete or a digest differs");
  }
  verifyHead();
  return remote.publish(draft.id);
}

if (process.argv[1] && import.meta.url === NodeURL.pathToFileURL(process.argv[1]).href) {
  const { GITHUB_REPOSITORY, GITHUB_REF, GITHUB_SHA: commit, VERSION: version } = process.env;
  if (GITHUB_REPOSITORY !== repository || GITHUB_REF !== "refs/heads/master") {
    throw new Error("Run the protected release workflow on Yamare master");
  }
  const assets = await collectAssets(version, "publish-mac");
  const release = publishDraft({ version, commit, assets });
  if (release.draft || release.tag_name !== `v${version}`)
    throw new Error("Release was not published");
  process.stdout.write(`Published ${release.html_url}\n`);
}
