import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

export const root = NodeURL.fileURLToPath(new URL("../", import.meta.url));
export const pinFile = "yamare/upstream.json";
export const manifests = [
  "apps/server/package.json",
  "apps/desktop/package.json",
  "apps/web/package.json",
  "packages/contracts/package.json",
];
export const source = "pingdotgg/t3code";
const semver = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const nightly = /^v(.+)-nightly\.(\d{8})\.(0|[1-9]\d*)$/;

function numbers(match, input) {
  const values = match?.slice(1).map(Number);
  if (!values?.every(Number.isSafeInteger)) throw new Error(`Invalid version ${input}`);
  return values;
}

export function parseTag(tag) {
  const match = nightly.exec(tag);
  if (!match) throw new Error(`Expected a T3 Code nightly tag, received ${tag}`);
  const base = numbers(semver.exec(match[1]), tag);
  const date = match[2];
  const iso = `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6)}`;
  const parsed = new Date(iso);
  if (!Number.isFinite(parsed.getTime()) || !parsed.toISOString().startsWith(iso)) {
    throw new Error(`Invalid nightly date ${date}`);
  }
  return [...base, ...numbers(match.slice(1), tag)];
}

const components = ["major", "minor", "patch"];
export function bump(version, part) {
  const values = numbers(semver.exec(version), version);
  const index = components.indexOf(part);
  if (index < 0 || !Number.isSafeInteger(values[index] + 1)) {
    throw new Error(`Cannot bump ${part} on ${version}`);
  }
  values[index]++;
  return values.fill(0, index + 1).join(".");
}

export function compareTags(a, b) {
  const left = parseTag(a);
  const right = parseTag(b);
  const first = left.findIndex((value, i) => value !== right[i]);
  return first === -1 ? 0 : Math.sign(left[first] - right[first]);
}

// One import, one increment. Skipped T3 builds do not consume Yamare version numbers.
export function mapVersion(current, from, to) {
  numbers(semver.exec(current), current);
  if (compareTags(to, from) < 0) throw new Error("Refusing to downgrade the upstream nightly");
  if (to === from) return current;
  const before = parseTag(from);
  const after = parseTag(to);
  const changed = before.findIndex((value, i) => value !== after[i]);
  return bump(current, components[Math.min(changed, 2)]);
}

export function readPin(directory = root) {
  const pin = JSON.parse(NodeFS.readFileSync(NodePath.resolve(directory, pinFile), "utf8"));
  if (pin.repository !== source || !/^[a-f0-9]{40}$/.test(pin.commit)) {
    throw new Error("Unexpected upstream repository or commit");
  }
  parseTag(pin.tag);
  numbers(semver.exec(pin.version), pin.version);
  return pin;
}

export function withVersion(content, version) {
  const previous = JSON.parse(content).version;
  if (typeof previous !== "string") throw new Error("Missing package version");
  const next = content.replace(/^  "version": "[^"]+",/m, `  "version": "${version}",`);
  if (JSON.parse(next).version !== version) throw new Error("Unexpected package version field");
  return next;
}

export function writePin(pin, directory = root) {
  numbers(semver.exec(pin.version), pin.version);
  const changes = manifests.map((file) => {
    const path = NodePath.resolve(directory, file);
    const text = NodeFS.readFileSync(path, "utf8");
    return [path, withVersion(text, pin.version)];
  });
  for (const [path, text] of changes) NodeFS.writeFileSync(path, text);
  NodeFS.writeFileSync(NodePath.resolve(directory, pinFile), JSON.stringify(pin, null, 2) + "\n");
}

export function verifyVersions(directory = root) {
  const pin = readPin(directory);
  for (const file of manifests) {
    const pkg = JSON.parse(NodeFS.readFileSync(NodePath.resolve(directory, file), "utf8"));
    if (pkg.version !== pin.version) throw new Error(`${file} must use Yamare ${pin.version}`);
  }
  return pin;
}

if (import.meta.main) {
  const [operation, part] = process.argv.slice(2);
  const pin = verifyVersions();
  if (operation === "bump") {
    writePin({ ...pin, version: bump(pin.version, part) });
    console.log(verifyVersions().version);
  } else if (operation === "preview") {
    const run = process.env.GITHUB_RUN_ID ?? String(Date.now());
    const attempt = process.env.GITHUB_RUN_ATTEMPT ?? "1";
    if (!/^[1-9]\d*$/.test(run) || !/^[1-9]\d*$/.test(attempt)) throw new Error("Invalid build ID");
    const day = new Date().toISOString().slice(0, 10).replaceAll("-", "");
    console.log(`${pin.version}-preview.${day}.${run}${attempt.padStart(3, "0")}`);
  } else if (!operation || operation === "current") {
    console.log(pin.version);
  } else {
    throw new Error("Use current, preview or bump major|minor|patch");
  }
}
