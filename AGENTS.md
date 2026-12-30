# Working on Yamare

Yamare is the independent desktop project in [richardamare/yamare](https://github.com/richardamare/yamare). Keep it useful on Apple silicon first and keep Windows and Linux working. The native shell runs a local server and the web interface. Remote environments have their own projects, providers and storage.

## Before editing

1. Read the user’s request, `git status -sb`, `git remote -v` and `git log -5 --oneline`. Keep other work intact. `origin` must point to Yamare for any push.
2. Check [the source pin](yamare/upstream.json) and run `node yamare/sync.mjs verify`. Read [projects](docs/user/projects.md) for user workflows and [the implementation guide](docs/internals/yamare.md) for ownership boundaries.
3. Install with `vp install --frozen-lockfile` when needed. The Vite+ toolchain uses the versions in [package.json](package.json). A worktree created in the app can already be running [setup](scripts/setup-worktree.ts). Check the marker in `.t3/setup-running` before starting another install. Inspect `.t3/setup-failed` if setup failed.

## Work safely

- Keep T3 Code, its Nightly install, their profiles and other repositories untouched. Never start a test server on real user data. Use a new disposable home and synthetic projects for tests. Keep logs, credentials, conversation data, pairing URLs and customer material out of this public repository.
- Launch development with `vp run dev:desktop` or `vp run dev`. Use the runner’s printed ports and pairing link. Keep `VITE_HTTP_URL` and `VITE_WS_URL` unset. Do not share a server externally unless requested.
- Stop only processes you started and identified at launch. Never kill by name or path. Bound loops, build parallelism and large test runs.
- Use deterministic tests by default. Ask before spending a subscription on live tests unless the user already authorized that provider and model. Keep personal task notes out of shared project context. Never silently substitute models.
- Keep the installed app’s `~/.yamare` home, Electron identity, CLI path, URL scheme and stable update feed distinct. A project worktree isolates file edits. It can still access local credentials and the network within its permissions.
- Keep upstream license and attribution notices. Replace upstream product branding in shipped surfaces. Keep analytics, hosted services and mobile distribution opt-in. Avoid restoring removed deployment tooling during imports.

## Changes and checks

Keep Yamare-specific code in `yamare/`, `apps/web/src/yamare` and the dedicated shared, contract and server modules where possible. Keep adapters into upstream code small. Follow existing Effect services, shared wire schemas and accessible UI primitives. Preserve project, environment and thread scope. Avoid new subscriptions on the streaming chat path.

Use `vp run check <paths>` for formatting, types and lint. Run focused tests with `vp test run <files>`. Browser tests run from `apps/web` with `vp test run --project browser --maxWorkers=2 <files>`. For visible changes, exercise a fresh desktop profile and inspect the UI at a narrow and a wide window size. Check loading, empty, offline, cancellation and restart behavior.

Translate new UI copy in each affected app. Run `vp run i18n:generate` inside the app, format its translation directory, then run `vp run i18n:check` from the root. See [internationalization](docs/internals/14_i18n.md), [testing](docs/internals/15_testing.md) and [model behavior](evals/README.md).

Before pushing, stage only the intended changes, inspect `git diff --cached` and run the applicable checks.

```sh
git diff --cached --check
node yamare/sync.mjs verify
node --test yamare/*.test.mjs
vp run check:changed origin/master --concurrency 1
```

Run `bash yamare/test.sh` for changes to projects, providers, packaging or updates. For workflow changes run `actionlint` and `shellcheck yamare/*.sh`. Use focused suites locally. CI runs the workspace static check, selected tests, web budget and native packaging. Never claim the whole monorepo suite passed based on those jobs.

## Delivery

Use focused conventional commits. Push directly to `origin/master` when authorized. Public issues and pull requests are disabled. Keep history fast-forward. If the branch advances, fetch and integrate the new work before retrying. Check the [Desktop workflow](https://github.com/richardamare/yamare/actions/workflows/ci.yml) for the pushed commit and report the exact verification state.

- **Import a new nightly** with [the sync runbook](docs/operations/upstream-sync.md). Use `node yamare/sync.mjs status`, then `sync` on a clean current `master`. Review and test the staged merge. Preserve both parents. Never reset this repository to upstream, import from upstream’s development branch, push upstream or mirror its tags.
- **Build a local Mac preview** with `bash yamare/preview-mac.sh`. It uses committed source. When asked to install the preview, quit Yamare first and add `--install`. See [development](docs/operations/00_development.md#local-mac-preview).
- **Release Yamare** with [the release runbook](docs/operations/03_release.md). Versions belong to Yamare. Publishing requires an explicit request and protected Apple signing credentials. Keep secrets out of build output and commits.

## Further reading

[Development](docs/operations/00_development.md) · [Architecture](docs/internals/01_architecture.md) · [Types and terms](docs/internals/00_glossary.md) · [Privacy](docs/user/privacy.md) · [Private vulnerability reporting](.github/SECURITY.md)
