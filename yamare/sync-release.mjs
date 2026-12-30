import { compareTags, parseTag, source } from "./version.mjs";

const api = `https://api.github.com/repos/${source}/releases`;
const maxPages = 5;

async function request(url) {
  const response = await fetch(url, {
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": "yamare-sync",
      "X-GitHub-Api-Version": "2022-11-28",
    },
    redirect: "error",
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`GitHub releases API returned HTTP ${response.status}`);
  return response.json();
}

// Public and unauthenticated on purpose: no token can leak from a sync.
export const githubReleases = {
  list: (page) => request(`${api}?per_page=100&page=${page}`),
  get: (tag) => request(`${api}/tags/${encodeURIComponent(tag)}`),
};

/** The tag and commit of a shipped nightly, or null for anything else. */
export function eligibleRelease(release) {
  const tag = release?.tag_name;
  try {
    parseTag(tag);
  } catch {
    return null;
  }
  const version = tag.slice(1);
  const uploaded = new Set(
    (release.assets ?? []).filter((asset) => asset.state === "uploaded").map((asset) => asset.name),
  );
  const shipped =
    release.draft === false &&
    release.prerelease === true &&
    typeof release.published_at === "string" &&
    Number.isFinite(Date.parse(release.published_at)) &&
    /^[a-f0-9]{40}$/.test(release.target_commitish) &&
    ["nightly-mac.yml", `T3-Code-${version}-arm64.dmg`, `T3-Code-${version}-arm64.zip`].every(
      (name) => uploaded.has(name),
    );
  return shipped ? { tag, commit: release.target_commitish } : null;
}

export async function latestRelease(releases) {
  for (let page = 1; page <= maxPages; page++) {
    const batch = await releases.list(page);
    if (!Array.isArray(batch)) throw new Error("Unexpected GitHub releases response");
    const eligible = batch.map(eligibleRelease).filter(Boolean);
    if (eligible.length > 0) return eligible.sort((a, b) => compareTags(b.tag, a.tag))[0];
    if (batch.length < 100) break;
  }
  throw new Error("No published T3 Code nightly with complete macOS arm64 assets was found");
}
