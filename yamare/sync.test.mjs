import * as NodeAssert from "node:assert/strict";
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeTest from "node:test";

import { eligibleRelease, latestRelease } from "./sync-release.mjs";
import { finish, isGuarded, status, sync, verify } from "./sync.mjs";
import { manifests, pinFile, readPin } from "./version.mjs";

// Fixtures must not inherit the developer's hooks, signing or an enclosing git command's repository.
process.env.GIT_CONFIG_GLOBAL = NodeOS.devNull;
process.env.GIT_CONFIG_NOSYSTEM = "1";
for (const name of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE"]) delete process.env[name];

const quiet = () => {};
const oldTag = "v0.1.19-nightly.20261229.100";
const newTag = "v0.1.19-nightly.20261230.101";

function release(tag, commit, overrides = {}) {
  const version = tag.slice(1);
  return {
    tag_name: tag,
    target_commitish: commit,
    draft: false,
    prerelease: true,
    published_at: "2026-12-30T00:00:00Z",
    assets: ["nightly-mac.yml", `T3-Code-${version}-arm64.dmg`, `T3-Code-${version}-arm64.zip`].map(
      (name) => ({ name, state: "uploaded" }),
    ),
    ...overrides,
  };
}

const listing = (...releases) => ({
  list: async () => releases,
  get: async (tag) => releases.find((entry) => entry.tag_name === tag),
});

function run(cwd, ...args) {
  const result = NodeChildProcess.spawnSync("git", args, { cwd, encoding: "utf8" });
  NodeAssert.equal(result.status, 0, `git ${args.join(" ")}: ${result.stderr}`);
  return result.stdout.trim();
}

function write(directory, files) {
  for (const [file, content] of Object.entries(files)) {
    const path = NodePath.join(directory, file);
    if (content === null) NodeFS.rmSync(path);
    else {
      NodeFS.mkdirSync(NodePath.dirname(path), { recursive: true });
      NodeFS.writeFileSync(path, content);
    }
  }
}

function commit(directory, message, files) {
  write(directory, files);
  run(directory, "add", "-A");
  run(directory, "commit", "-q", "-m", message);
  return run(directory, "rev-parse", "HEAD");
}

const read = (directory, file) => NodeFS.readFileSync(NodePath.join(directory, file), "utf8");
const manifest = (version, extra) =>
  `{\n  "name": "pkg",\n  "version": "${version}",\n  "private": true,\n  "type": "module",\n  "license": "MIT",\n  "description": "${extra}"\n}\n`;
const allManifests = (version, extra = "base") =>
  Object.fromEntries(manifests.map((file) => [file, manifest(version, extra)]));

/** A synthetic upstream, a fork of it on origin, and a checkout of the fork. */
function fixture(t, { upstreamChanges = {}, forkChanges = {} } = {}) {
  const temp = NodeFS.realpathSync(
    NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "yamare-sync-")),
  );
  t.after(() => NodeFS.rmSync(temp, { recursive: true, force: true }));
  const [upstream, origin, directory] = ["upstream", "origin.git", "fork"].map((name) =>
    NodePath.join(temp, name),
  );
  const identify = (repo) => {
    run(repo, "config", "user.name", "Test");
    run(repo, "config", "user.email", "test@example.invalid");
  };
  run(temp, "init", "-q", "-b", "main", upstream);
  identify(upstream);
  const base = commit(upstream, "base", {
    ...allManifests("0.1.19"),
    "README.md": "upstream\n",
    "src/app.txt": "one\n",
    ".vercelignore": "x\n",
    "apps/marketing/page.txt": "page\n",
    ".github/workflows/release.yml": "upstream release\n",
  });
  run(upstream, "tag", "-a", "-m", oldTag, oldTag);

  run(temp, "clone", "-q", "--no-tags", upstream, directory);
  identify(directory);
  run(directory, "switch", "-q", "-c", "master");
  commit(directory, "fork", {
    ...allManifests("0.1.0"),
    [pinFile]: JSON.stringify(
      { repository: "pingdotgg/t3code", tag: oldTag, commit: base, version: "0.1.0" },
      null,
      2,
    ),
    "README.md": "yamare\n",
    ".vercelignore": null,
    "apps/marketing/page.txt": null,
    ".github/workflows/release.yml": null,
    ...forkChanges,
  });
  run(temp, "init", "-q", "--bare", origin);
  run(directory, "remote", "set-url", "origin", origin);
  run(directory, "push", "-q", "origin", "master");

  const next = commit(upstream, "next", {
    ...allManifests("0.1.20"),
    "README.md": "upstream v2\n",
    "src/app.txt": "two\n",
    ".vercelignore": "y\n",
    "apps/marketing/page.txt": "page v2\n",
    "apps/marketing/new.txt": "new\n",
    ".github/workflows/deploy.yml": "deploy\n",
    "src/fixture.txt": "<<<<<<< upstream fixture\n",
    ...upstreamChanges,
  });
  run(upstream, "tag", "-a", "-m", newTag, newTag);
  const context = {
    directory,
    originUrls: [origin],
    originUrl: origin,
    upstreamUrl: upstream,
    releases: listing(release(newTag, next), release(oldTag, base)),
  };
  return { context, directory, upstream, base, next };
}

NodeTest.test("only shipped nightlies are eligible, ordered by date and build", async () => {
  const sha = "a".repeat(40);
  const good = release(newTag, sha);
  NodeAssert.deepEqual(eligibleRelease(good), { tag: newTag, commit: sha });
  for (const overrides of [
    { draft: true },
    { prerelease: false },
    { published_at: null },
    { target_commitish: "main" },
    { tag_name: "v0.1.19" },
    { assets: good.assets.slice(1) },
    { assets: good.assets.map((asset) => ({ ...asset, state: "starter" })) },
    { assets: release(oldTag, sha).assets },
  ]) {
    NodeAssert.equal(eligibleRelease({ ...good, ...overrides }), null, JSON.stringify(overrides));
  }
  const tags = [
    "v0.1.19-nightly.20261230.9",
    "v0.1.19-nightly.20261230.10",
    "v0.1.19-nightly.20261229.999",
  ];
  const latest = await latestRelease(listing(...tags.map((tag) => release(tag, sha))));
  NodeAssert.equal(latest.tag, tags[1]);
  await NodeAssert.rejects(latestRelease(listing()), /No published/);
});

NodeTest.test("guarded paths cover fork files and removed deployment files only", () => {
  for (const path of [
    ".github/workflows/new.yml",
    "assets/prod/icon.png",
    "apps/web/public/favicon.ico",
    "apps/web/public/manifest.webmanifest",
    "docs/operations/upstream-sync.md",
    "docs/user/install.md",
    "docs/user/projects.md",
    "docs/user/privacy.md",
    "apps/docs/index.md",
    "docs/operations/00_development.md",
    "vercel.json",
    ".vercel/project.json",
    "apps/web/vercel.ts",
    "infra/website/vercel.config.mjs",
    "apps/website/.vercelignore",
    "scripts/notify-discord-release.test.ts",
  ]) {
    NodeAssert.ok(isGuarded(path), path);
  }
  for (const path of [
    "apps/web/src/main.tsx",
    "apps/web/src/providers/vercel.ts",
    "package.json",
    "packages/x/README.md",
    "docs/user/tools.md",
  ]) {
    NodeAssert.ok(!isGuarded(path), path);
  }
});

NodeTest.test("a clean import is left staged with protected paths intact", async (t) => {
  const { context, directory, next } = fixture(t);
  const head = run(directory, "rev-parse", "HEAD");
  await status(context, quiet);
  NodeAssert.equal(run(directory, "status", "--porcelain"), "");

  const lines = [];
  await sync(context, (line) => lines.push(line));

  NodeAssert.match(lines.join("\n"), /apps\/marketing\/new\.txt/);
  NodeAssert.equal(run(directory, "rev-parse", "HEAD"), head);
  NodeAssert.equal(run(directory, "rev-parse", "MERGE_HEAD"), next);
  NodeAssert.equal(read(directory, "src/app.txt"), "two\n");
  NodeAssert.equal(read(directory, "README.md"), "yamare\n");
  for (const path of [".vercelignore", "apps/marketing", ".github/workflows/deploy.yml"]) {
    NodeAssert.ok(!NodeFS.existsSync(NodePath.join(directory, path)), path);
  }
  NodeAssert.deepEqual(readPin(directory), {
    repository: "pingdotgg/t3code",
    tag: newTag,
    commit: next,
    version: "0.1.1",
  });
  await finish(context, quiet);
  NodeAssert.equal(readPin(directory).version, "0.1.1");

  run(directory, "commit", "-q", "-m", "import");
  verify(context, quiet);
  run(directory, "push", "-q", "origin", "master");
  NodeAssert.equal(await sync(context, quiet), null);
  NodeAssert.equal(run(directory, "status", "--porcelain"), "");
});

NodeTest.test("source conflicts stay visible until resolved and finished", async (t) => {
  const { context, directory } = fixture(t, {
    forkChanges: { "src/app.txt": "yamare\n" },
  });
  await NodeAssert.rejects(sync(context, quiet), /src\/app\.txt[\s\S]*sync\.mjs finish/);
  NodeAssert.match(read(directory, "src/app.txt"), /^<<<<<<< /);
  NodeAssert.equal(readPin(directory).tag, oldTag);
  await NodeAssert.rejects(sync(context, quiet), /MERGE_HEAD/);
  await NodeAssert.rejects(finish(context, quiet), /src\/app\.txt/);

  run(directory, "add", "src/app.txt");
  await NodeAssert.rejects(finish(context, quiet), /Conflict markers remain/);

  write(directory, { "src/app.txt": "both\n" });
  run(directory, "add", "src/app.txt");
  write(directory, { "README.md": "edited during import\n" });
  await NodeAssert.rejects(finish(context, quiet), /Protected files/);
  NodeAssert.equal(read(directory, "README.md"), "edited during import\n");
  run(directory, "restore", "README.md");
  await finish(context, quiet);
  NodeAssert.equal(readPin(directory).tag, newTag);
});

NodeTest.test("a manifest merges around the version but keeps real conflicts", async (t) => {
  const file = manifests[0];
  const conflicting = fixture(t, {
    forkChanges: { [file]: manifest("0.1.0", "ours") },
    upstreamChanges: { [file]: manifest("0.1.20", "theirs") },
  });
  await NodeAssert.rejects(sync(conflicting.context, quiet), /apps\/server\/package\.json/);
  NodeAssert.match(read(conflicting.directory, file), /ours[\s\S]*theirs/);

  const separate = fixture(t, {
    forkChanges: { [file]: manifest("0.1.0", "base").replace('"pkg"', '"ours"') },
  });
  await sync(separate.context, quiet);
  NodeAssert.deepEqual(
    JSON.parse(read(separate.directory, file)),
    JSON.parse(manifest("0.1.1", "base").replace('"pkg"', '"ours"')),
  );
});

NodeTest.test("unsafe states and substituted or diverged sources are refused", async (t) => {
  const { context, directory, upstream, base, next } = fixture(t);
  const refuses = async (pattern, overrides = {}) => {
    await NodeAssert.rejects(sync({ ...context, ...overrides }, quiet), pattern);
    NodeAssert.ok(!NodeFS.existsSync(NodePath.join(directory, ".git/MERGE_HEAD")));
  };
  write(directory, { "untracked.txt": "x" });
  await refuses(/clean working tree/);
  write(directory, { "untracked.txt": null });
  await refuses(/origin must be/, { originUrls: ["elsewhere"] });
  await refuses(/retagged/, { releases: listing(release(newTag, base)) });
  await refuses(/older than pinned/, {
    releases: listing(release("v0.1.19-nightly.20261228.1", base)),
  });

  run(upstream, "switch", "-q", "--orphan", "other");
  const unrelated = commit(upstream, "unrelated", { "x.txt": "x\n" });
  const tag = "v0.1.19-nightly.20261231.1";
  run(upstream, "tag", tag);
  await refuses(/diverged/, { releases: listing(release(tag, unrelated)) });

  run(upstream, "tag", "-f", "-a", "-m", "moved", oldTag, next);
  await refuses(/retagged/);
  run(upstream, "tag", "-f", oldTag, base);

  commit(directory, "local only", { "local.txt": "x\n" });
  await refuses(/differs from origin/);
});

NodeTest.test(
  "new hosting dependencies or deployment scripts fail verification before a push",
  (t) => {
    const { context, directory } = fixture(t);
    const file = "apps/tasks/package.json";
    const setManifest = (manifest) => {
      write(directory, { [file]: JSON.stringify(manifest) });
      run(directory, "add", file);
    };
    for (const manifest of [
      { dependencies: { "@vercel/analytics": "1.0.0" } },
      { dependencies: { "@t3tools/provider-fx": "workspace:*" } },
      { optionalDependencies: { "@t3tools/provider-fx": "workspace:*" } },
      { devDependencies: { cli: "npm:vercel@latest" } },
      { scripts: { deploy: "vp exec vercel@latest deploy" } },
    ]) {
      setManifest(manifest);
      NodeAssert.throws(() => verify(context, quiet), /Vercel/);
    }
    setManifest({
      devDependencies: { "@t3tools/provider-fx": "workspace:*" },
      scripts: { test: "vp test run vercel-integration.test.ts" },
    });
    verify(context, quiet);
  },
);

NodeTest.test("a shallow checkout verifies pinned metadata and removed files", (t) => {
  const { context, directory } = fixture(t);
  const shallow = `${directory}-shallow`;
  run(directory, "clone", "-q", "--depth=1", `file://${context.originUrl}`, shallow);
  const lines = [];
  verify({ ...context, directory: shallow }, (line) => lines.push(line));
  NodeAssert.match(lines[0], /Shallow/);
  write(shallow, { ".vercelignore": "x\n" });
  run(shallow, "add", ".vercelignore");
  NodeAssert.throws(() => verify({ ...context, directory: shallow }, quiet), /stay removed/);
});
