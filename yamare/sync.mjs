import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { eligibleRelease, githubReleases, latestRelease } from "./sync-release.mjs";
import {
  compareTags,
  manifests,
  mapVersion,
  pinFile,
  readPin,
  root,
  source,
  verifyVersions,
  withVersion,
  writePin,
} from "./version.mjs";

const fork = "richardamare/yamare";
const branch = "master";
const production = {
  directory: root,
  originUrls: [
    `https://github.com/${fork}.git`,
    `https://github.com/${fork}`,
    `git@github.com:${fork}.git`,
  ],
  originUrl: `https://github.com/${fork}.git`,
  upstreamUrl: `https://github.com/${source}.git`,
  releases: githubReleases,
};

// Paths an import never changes: the fork's own files, and upstream deployment files it removed.
const removed = [
  /^(?:(?:apps|packages|infra)\/[^/]+\/)?(?:\.vercelignore|\.vercel\/.*|vercel(?:\.config)?\.(?:json|[mc]?[jt]s))$/i,
  /^apps\/(marketing|docs)\//,
  /^infra\/(status|task-cache)\//,
  /^\.coderabbit\.config\.ts$/,
  /^\.macroscope\//,
  /^\.task-cache\.json$/,
  /^scripts\/notify-discord-release[^/]*\.ts$/,
  /^apps\/server\/scripts\/record-fx-acp-replay-fixture\.ts$/,
  /^packages\/provider-fx\/src\/client\.ts$/,
  /^docs\/user\/providers-fx\.md$/,
];
const owned = [
  /^(\.github|yamare|assets|apps\/desktop\/resources\/dmg)\//,
  /^(AGENTS|CLAUDE|CONTRIBUTING|README)\.md$/,
  /^(\.env\.example|t3\.json)$/,
  /^apps\/web\/public\/(apple-touch-icon\.png|favicon[^/]*\.(png|ico)|icon-[^/]*\.png|manifest\.webmanifest)$/,
  /^docs\/operations\/(00_development|03_release|upstream-sync)\.md$/,
  /^docs\/user\/(install|projects|privacy|telemetry|updating|welcome-page|faq)\.md$/,
  /^docs\/internals\/yamare\.md$/,
];
export const isGuarded = (path) => [...owned, ...removed].some((pattern) => pattern.test(path));

const recovery = `To continue: resolve each conflict, \`git add\` the result, then run
  node yamare/sync.mjs finish
To give up (discards your conflict resolutions): git merge --abort`;

function git(directory, args, { network = false, allow = [0] } = {}) {
  const env = { ...process.env, GIT_OPTIONAL_LOCKS: "0", GIT_NO_REPLACE_OBJECTS: "1" };
  for (const name of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_OBJECT_DIRECTORY"]) {
    delete env[name];
  }
  if (network) {
    // No user or system config: nothing can rewrite the pinned URL or attach credentials.
    Object.assign(env, {
      GIT_CONFIG_GLOBAL: NodeOS.devNull,
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_TERMINAL_PROMPT: "0",
    });
  }
  const result = NodeChildProcess.spawnSync("git", ["--literal-pathspecs", ...args], {
    cwd: directory,
    env,
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
    timeout: network ? 600_000 : undefined,
  });
  if (result.error) throw result.error;
  if (!allow.includes(result.status)) {
    throw new Error(`git ${args[0]} failed: ${result.stderr.trim() || result.stdout.trim()}`);
  }
  return result;
}

const out = (directory, args) => git(directory, args).stdout.trim();
const paths = (directory, args) => git(directory, args).stdout.split("\0").filter(Boolean);
const succeeds = (directory, args) => git(directory, args, { allow: [0, 1, 128] }).status === 0;
const isAncestor = (directory, ancestor, commit) =>
  git(directory, ["merge-base", "--is-ancestor", ancestor, commit], { allow: [0, 1] }).status === 0;
const mergeHead = (directory) =>
  git(directory, ["rev-parse", "-q", "--verify", "MERGE_HEAD"], { allow: [0, 1] }).stdout.trim();
const gitFile = (directory, name) =>
  NodePath.resolve(directory, out(directory, ["rev-parse", "--git-path", name]));
const isShallow = (directory) =>
  out(directory, ["rev-parse", "--is-shallow-repository"]) !== "false";

const unmerged = (directory) => [
  ...new Set(
    paths(directory, ["ls-files", "-u", "-z"]).map((entry) => entry.slice(entry.indexOf("\t") + 1)),
  ),
];
const touched = (directory) => [
  ...new Set([
    ...paths(directory, ["diff", "--name-only", "--no-renames", "-z", "HEAD"]),
    ...unmerged(directory),
  ]),
];

function operationInProgress(directory) {
  return [
    "MERGE_HEAD",
    "CHERRY_PICK_HEAD",
    "REVERT_HEAD",
    "BISECT_LOG",
    "rebase-merge",
    "rebase-apply",
  ].find((name) => NodeFS.existsSync(gitFile(directory, name)));
}

function assertRepository({ directory, originUrls }) {
  const top = out(directory, ["rev-parse", "--show-toplevel"]);
  if (NodeFS.realpathSync(top) !== NodeFS.realpathSync(directory)) {
    throw new Error("Run the sync from the repository root checkout");
  }
  const origin = git(directory, ["config", "--local", "--get-all", "remote.origin.url"], {
    allow: [0, 1],
  }).stdout.trim();
  if (!originUrls.includes(origin)) throw new Error(`origin must be ${originUrls[0]}`);
  const rewrites = git(directory, ["config", "--get-regexp", "^url\\."], {
    network: true,
    allow: [0, 1],
  }).stdout.trim();
  if (rewrites) throw new Error("Remove the url.* rewrites from this repository's git config");
  if (out(directory, ["branch", "--show-current"]) !== branch) {
    throw new Error(`Switch to ${branch} first`);
  }
  if (isShallow(directory)) throw new Error("Syncing needs a full clone, not a shallow one");
}

function remoteCommit(directory, url, ref) {
  const refs = new Map(
    git(directory, ["ls-remote", url, ref, `${ref}^{}`], { network: true })
      .stdout.split("\n")
      .filter(Boolean)
      .map((line) => line.split("\t").reverse()),
  );
  return refs.get(`${ref}^{}`) ?? refs.get(ref);
}

function assertTag({ directory, upstreamUrl }, { tag, commit }) {
  const actual = remoteCommit(directory, upstreamUrl, `refs/tags/${tag}`);
  if (actual !== commit) {
    throw new Error(
      `${tag} points to ${actual ?? "nothing"}, expected ${commit}. It was retagged, removed or substituted; do not import it.`,
    );
  }
}

/** The newest shipped nightly, checked against the pin. Reads only. */
async function selectTarget(context, pin) {
  assertTag(context, pin);
  const target = await latestRelease(context.releases);
  const order = compareTags(target.tag, pin.tag);
  if (order < 0) {
    throw new Error(`Newest published nightly ${target.tag} is older than pinned ${pin.tag}`);
  }
  if (order === 0 && target.commit !== pin.commit) {
    throw new Error(`Release ${pin.tag} no longer matches the pinned commit`);
  }
  if (order > 0) assertTag(context, target);
  return target;
}

export async function status(context = production, log = console.log) {
  const { directory } = context;
  const pin = readPin(directory);
  log(`Yamare ${pin.version}, pinned to ${pin.tag} (${pin.commit.slice(0, 12)})`);
  log(`Branch ${out(directory, ["branch", "--show-current"]) || "(detached)"}`);
  const changes = out(directory, ["status", "--porcelain", "--untracked-files=all"]);
  log(changes ? "Working tree has uncommitted changes" : "Working tree is clean");
  const operation = operationInProgress(directory);
  if (operation) log(`Unfinished git operation: ${operation}`);
  const target = await selectTarget(context, pin);
  log(
    target.tag === pin.tag
      ? "Up to date with the newest published nightly"
      : `Newest published nightly: ${target.tag} (${target.commit.slice(0, 12)})`,
  );
  return target;
}

export function verify(context = production, log = console.log) {
  const { directory } = context;
  const pin = verifyVersions(directory);
  const conflicts = unmerged(directory);
  if (conflicts.length) throw new Error(`Unresolved conflicts:\n${conflicts.join("\n")}`);
  const tracked = paths(directory, ["ls-files", "-z"]);
  const present = tracked.filter((path) => removed.some((pattern) => pattern.test(path)));
  if (present.length) {
    throw new Error(`Upstream deployment files must stay removed:\n${present.join("\n")}`);
  }
  // A new upstream workspace can add hosting without touching the old deployment files.
  // Limit this to direct dependencies and scripts. Transitive optional peers and code
  // handling a user's own deployments do not configure Yamare hosting.
  for (const file of tracked.filter((path) =>
    /^(?:(?:apps|infra|packages)\/[^/]+\/)?package\.json$/.test(path),
  )) {
    const path = NodePath.join(directory, file);
    const manifest = JSON.parse(NodeFS.readFileSync(path, "utf8"));
    for (const section of ["dependencies", "devDependencies", "optionalDependencies"]) {
      for (const [name, version] of Object.entries(manifest[section] ?? {})) {
        if (
          (section !== "devDependencies" && name === "@t3tools/provider-fx") ||
          /^(?:vercel$|@vercel\/)/.test(name) ||
          /^npm:(?:vercel(?:@|$)|@vercel\/)/.test(version)
        ) {
          throw new Error(
            `Remove the Vercel dependency ${name} in ${file} before completing the import`,
          );
        }
      }
    }
    for (const [name, command] of Object.entries(manifest.scripts ?? {})) {
      if (/(?:^|[\s;&|])(?:vercel(?:@[\w.-]+)?|@vercel\/cli)(?:$|[\s;&|])/.test(command)) {
        throw new Error(`Remove the Vercel script ${name} in ${file} before completing the import`);
      }
    }
  }
  if (isShallow(directory)) {
    log("Shallow checkout: checked the pinned metadata, not the upstream ancestry");
  } else {
    const merging = mergeHead(directory);
    const contained = [merging, "HEAD"]
      .filter(Boolean)
      .some(
        (head) =>
          succeeds(directory, ["cat-file", "-e", `${pin.commit}^{commit}`]) &&
          isAncestor(directory, pin.commit, head),
      );
    if (!contained) {
      throw new Error(
        `Pinned commit ${pin.commit} is not in this history (was the merge squashed?)`,
      );
    }
  }
  log(`Verified Yamare ${pin.version} at ${pin.tag}`);
  return pin;
}

// Puts every guarded path back to HEAD and records which other files git could not merge.
function protect(directory, stateFile, state) {
  for (const path of touched(directory).filter(isGuarded)) {
    if (succeeds(directory, ["cat-file", "-e", `HEAD:${path}`])) {
      git(directory, ["checkout", "-q", "HEAD", "--", path]);
    } else {
      git(directory, ["rm", "-q", "-f", "--ignore-unmatch", "--", path]);
    }
  }
  const protectedState = { ...state, conflicts: unmerged(directory) };
  NodeFS.writeFileSync(stateFile, JSON.stringify(protectedState));
  return protectedState;
}

// A version-only disagreement is expected: upstream bumps the line Yamare owns. Everything else in
// the manifest still goes through a normal three-way merge and conflicts if it has to.
function resolveManifests(directory) {
  const conflicts = unmerged(directory);
  for (const file of manifests.filter((manifest) => conflicts.includes(manifest))) {
    const temp = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "yamare-merge-"));
    try {
      const [base, ours, theirs] = [1, 2, 3].map(
        (stage) => git(directory, ["show", `:${stage}:${file}`]).stdout,
      );
      const { version } = JSON.parse(ours);
      const inputs = [ours, withVersion(base, version), withVersion(theirs, version)].map(
        (content, index) => {
          const path = NodePath.join(temp, String(index));
          NodeFS.writeFileSync(path, content);
          return path;
        },
      );
      const merged = git(directory, ["merge-file", "-p", ...inputs], {
        allow: Array.from({ length: 256 }, (_, code) => code),
      });
      if (merged.status !== 0) continue;
      NodeFS.writeFileSync(NodePath.join(directory, file), merged.stdout);
      git(directory, ["add", "--", file]);
    } catch (error) {
      // Missing stages or an unreadable manifest: leave the conflict for a person.
      console.warn(`Left ${file} conflicted: ${error.message}`);
    } finally {
      NodeFS.rmSync(temp, { recursive: true, force: true });
    }
  }
}

function complete(context, state, log) {
  const { directory } = context;
  resolveManifests(directory);
  const conflicts = unmerged(directory);
  if (conflicts.length) {
    throw new Error(`Merge of ${state.tag} has conflicts:\n${conflicts.join("\n")}\n\n${recovery}`);
  }
  // Only files that conflicted: upstream may ship marker-like lines in fixtures.
  const markers = state.conflicts.length
    ? git(directory, ["diff", "--cached", "--check", "--", ...state.conflicts], { allow: [0, 2] })
        .stdout.split("\n")
        .filter((line) => line.includes("leftover conflict marker"))
    : [];
  if (markers.length) throw new Error(`Conflict markers remain:\n${markers.join("\n")}`);
  const unstaged = paths(directory, ["diff", "--name-only", "-z"]).filter(
    (path) => path !== pinFile,
  );
  if (unstaged.length) {
    throw new Error(`Stage or revert these first:\n${unstaged.join("\n")}\n\n${recovery}`);
  }
  // Recompute from the committed pin so that running finish again gives the same version.
  git(directory, ["checkout", "-q", "HEAD", "--", pinFile]);
  const pin = readPin(directory);
  writePin(
    {
      ...pin,
      tag: state.tag,
      commit: state.commit,
      version: mapVersion(pin.version, pin.tag, state.tag),
    },
    directory,
  );
  git(directory, ["add", "--", ...manifests, pinFile]);
  const next = verify(context, log);
  log(`Merge prepared, not committed. Review \`git diff --cached\`, then:
  git commit -m "chore: import T3 Code ${next.tag} as Yamare ${next.version}"
  git push origin ${branch}`);
  return next;
}

export async function sync(context = production, log = console.log) {
  const { directory, originUrl, upstreamUrl } = context;
  assertRepository(context);
  const operation = operationInProgress(directory);
  if (operation) {
    throw new Error(`Finish or abort the current git operation first (${operation})\n${recovery}`);
  }
  if (out(directory, ["status", "--porcelain", "--untracked-files=all"])) {
    throw new Error("Commit or remove your changes first; syncing needs a clean working tree");
  }
  const head = out(directory, ["rev-parse", "HEAD"]);
  if (remoteCommit(directory, originUrl, `refs/heads/${branch}`) !== head) {
    throw new Error(`Local ${branch} differs from origin/${branch}; pull or push first`);
  }
  const pin = verify(context, log);
  const target = await selectTarget(context, pin);
  if (target.commit === pin.commit) {
    log(`Nothing to import: ${target.tag} has the source already pinned as ${pin.tag}`);
    return null;
  }
  git(
    directory,
    [
      "fetch",
      "--no-tags",
      "--no-write-fetch-head",
      "--no-recurse-submodules",
      upstreamUrl,
      `refs/tags/${target.tag}`,
    ],
    { network: true },
  );
  if (!isAncestor(directory, pin.commit, target.commit)) {
    throw new Error(`${target.tag} does not descend from ${pin.tag}; upstream history diverged`);
  }
  if (isAncestor(directory, target.commit, "HEAD")) {
    throw new Error(`${target.tag} is already in history but not pinned; fix ${pinFile} by hand`);
  }
  const changes = paths(directory, [
    "diff",
    "--name-only",
    "--no-renames",
    "-z",
    pin.commit,
    target.commit,
  ]);
  // git overwrites ignored files without asking.
  const tracked = new Set(paths(directory, ["ls-files", "-z"]));
  const clobbered = changes.filter(
    (path) => !tracked.has(path) && NodeFS.existsSync(NodePath.join(directory, path)),
  );
  if (clobbered.length) {
    throw new Error(`Move these untracked files out of the way first:\n${clobbered.join("\n")}`);
  }

  const stateFile = gitFile(directory, "yamare-sync.json");
  const state = { tag: target.tag, commit: target.commit, head };
  NodeFS.writeFileSync(stateFile, JSON.stringify(state));
  const merge = git(
    directory,
    [
      "-c",
      "rerere.enabled=false",
      "-c",
      `branch.${branch}.mergeOptions=`,
      "merge",
      "--no-ff",
      "--no-commit",
      "--no-autostash",
      target.commit,
    ],
    { allow: [0, 1, 2, 128] },
  );
  if (mergeHead(directory) !== target.commit) {
    throw new Error(`git merge did not start: ${merge.stderr.trim() || merge.stdout.trim()}`);
  }
  const protectedState = protect(directory, stateFile, state);
  const ignored = changes.filter(isGuarded);
  if (ignored.length) {
    log(`Kept Yamare's version of these upstream changes:\n  ${ignored.join("\n  ")}`);
  }
  return complete(context, protectedState, log);
}

export async function finish(context = production, log = console.log) {
  const { directory } = context;
  assertRepository(context);
  const merging = mergeHead(directory);
  const stateFile = gitFile(directory, "yamare-sync.json");
  if (!merging || !NodeFS.existsSync(stateFile)) throw new Error("There is no sync to finish");
  const state = JSON.parse(NodeFS.readFileSync(stateFile, "utf8"));
  if (state.commit !== merging || state.head !== out(directory, ["rev-parse", "HEAD"])) {
    throw new Error("The merge in progress is not the one sync started; run `git merge --abort`");
  }
  const release = eligibleRelease(await context.releases.get(state.tag));
  if (release?.tag !== state.tag || release.commit !== state.commit) {
    throw new Error(`${state.tag} is no longer a published nightly for ${state.commit}`);
  }
  assertTag(context, state);
  // Without a conflict list, sync died before protecting anything, so there are no hand edits yet.
  if (!state.conflicts) return complete(context, protect(directory, stateFile, state), log);
  // These may be hand edits, so never discard them here.
  const edited = touched(directory).filter((path) => isGuarded(path) && path !== pinFile);
  if (edited.length) {
    throw new Error(
      `Protected files must match HEAD during an import. Save your edits, run \`git restore --source=HEAD --staged --worktree -- <path>\` (or \`git rm\` for new files), and apply them after the merge commit:\n${edited.join("\n")}`,
    );
  }
  return complete(context, state, log);
}

if (import.meta.main) {
  const commands = { status, sync, finish, verify };
  const [command, ...rest] = process.argv.slice(2);
  try {
    if (!Object.hasOwn(commands, command ?? "") || rest.length) {
      throw new Error("Use: node yamare/sync.mjs status|sync|finish|verify");
    }
    await commands[command]();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
