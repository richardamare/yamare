# Importing a T3 Code nightly

Yamare is a standalone repository. Releases from [pingdotgg/t3code](https://github.com/pingdotgg/t3code/releases) supply its upstream history. `origin/master` is the only integration branch. Importing preserves Yamare’s commits and records both parents. This makes the next merge use the previous upstream revision as its base.

## Run an import

Use a clean, full clone on `master`. The source script reads the public GitHub API and the pinned Git URL without requiring an upstream remote or token.

```sh
git status -sb
git remote -v
git pull --ff-only origin master
node yamare/sync.mjs status
node yamare/sync.mjs sync
```

An unchanged nightly is a no-op. An eligible release must be a published prerelease with a valid nightly tag, the macOS update manifest, Apple silicon DMG and ZIP, and a tag that points at the release commit. The commit must descend from the current pin. A moved tag, rollback or divergent history calls for investigation.

A successful update stops at an **uncommitted merge**. Read the protected-path summary. [The sync script](../../yamare/sync.mjs) keeps the fork’s workflows, assets, agent guide, release tooling and branding and prevents removed infrastructure from returning. Review upstream changes to those files for improvements worth porting in a separate commit. Verification flags Vercel deployment files, direct Vercel dependencies, CLI scripts and runtime dependencies on the fx provider. The scripted mobile evaluation and offline replays keep a development-only adapter. The shipped clients, server and CLI exclude it. Remove new hosting hooks from any affected workspace and update the lockfile before finishing the merge.

If there are conflicts, inspect both sides, preserve the current Yamare behavior while integrating upstream changes, and stage resolved files explicitly. Continue with `node yamare/sync.mjs finish`. To abandon the pending import and discard its resolutions, use `git merge --abort`.

## Review and deliver

```sh
git diff --cached --stat
git diff --cached --check
node yamare/sync.mjs verify
vp install --frozen-lockfile
node --test yamare/*.test.mjs
bash yamare/test.sh
vp run check:changed origin/master --concurrency 1
```

Inspect each diagnostic. Git may flag the single-space blank context lines in a dependency patch. Do not edit a patch that must match its lockfile hash. Verify identity with `git diff --cached --exit-code MERGE_HEAD -- patches/`, then check the remaining paths with `git diff --cached --check -- . ':!patches/*'`.

Check project creation, coordinator and worker roles, provider routing, local links, the update feed, profile isolation, translated copy and new network destinations. See [the implementation guide](../internals/yamare.md). Review the full staged diff before committing. Use the commit title printed by the tool.

```sh
git commit
git show --no-patch --format='%h %p %s' HEAD
node yamare/sync.mjs verify
git push origin master
node yamare/sync.mjs sync
```

The merge must have two parents. Do not squash, rebase or force-push it. Check the [Desktop workflow](https://github.com/richardamare/yamare/actions/workflows/ci.yml) for the pushed SHA. A repeat sync reports the same pin unless a newer qualifying nightly has appeared. An upstream import never publishes a binary. See [version mapping and release](03_release.md).
