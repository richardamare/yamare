# Syncing T3 Code nightlies

Yamare is a standalone repository that imports published T3 Code nightlies into `master`. It never
follows upstream `main`.

```sh
node yamare/sync.mjs status   # what is pinned and what is newest, changes nothing
node yamare/sync.mjs sync     # prepare the import
node yamare/sync.mjs verify   # offline check of the pin, versions and removed files
```

`sync` needs a clean, full clone of `richardamare/yamare` on `master` that matches `origin/master`.
It stops with an uncommitted merge. Review `git diff --cached`, run the checks, then commit and push
with the commands it prints.

Commit the import as a merge. Squashing or rebasing it drops the upstream ancestry that the next sync
and `verify` depend on. A shallow checkout can only check the pinned metadata.

## Which release is imported

The newest published prerelease nightly that has `nightly-mac.yml` and both macOS arm64 downloads.
The sync stops if a tag no longer points at the commit its release was built from, if the newest
nightly is older than the pin, or if it does not descend from the pinned commit. Do not work around
these; find out what happened upstream.

## Protected files

Upstream changes to the paths listed in [`yamare/sync.mjs`](../../yamare/sync.mjs) are dropped, and
the sync prints which ones. Read that list: a change to an upstream workflow or release runbook may
need to be carried into Yamare by hand, in a separate commit after the import.

## Conflicts

Resolve each file, `git add` it, then run `node yamare/sync.mjs finish`. Do not run `git commit`
before `finish`, or the version and pin stay old. Leave protected files alone until the import is
committed.

`git merge --abort` gives up and discards the resolutions.
