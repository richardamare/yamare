# Yamare

Run a project from one ongoing conversation. Give the coordinator shared instructions and reference notes, delegate work to different coding agents, review their evidence and pick up where you left off.

**Yamare is an independent, unofficial project based on [T3 Code](https://github.com/pingdotgg/t3code). It is not affiliated with, endorsed by, or maintained by T3 Tools, Inc.**

## Start a project

1. Create a project or choose an existing folder. Choose **Start a regular chat**, or create a coordinator to bring decisions and results together in one place.
2. Ask for subagents directly in chat. You can make an existing conversation the coordinator with **Set up coordinator → Use this thread**.
3. Open **Tasks** to track work. **Delegate…** sends selected tasks to parallel workers. For recurring roles, **Bots and workers** lets you keep a specialist’s chat or save a preset for a fresh worker each time.
4. Choose **Track workers…** to save assignments from chat. Use **Check in** for a status report. Request an independent review and read the evidence before marking a task **Done**. Use **Prepare handoff** to share selected records with another coordinator.
5. Select **All projects** to see tasks from several projects together. Open a row to return to its project or worker conversation.

[Project walkthrough](docs/user/projects.md) · [Install](docs/user/install.md) · [Privacy](docs/user/privacy.md) · [Troubleshooting](docs/user/projects.md#troubleshooting)

## Run on Apple silicon

Install Git, [Vite+](https://viteplus.dev/guide/), Rust and Xcode 26 or newer. Vite+ selects the pinned Node and pnpm versions.

```sh
git clone https://github.com/richardamare/yamare.git
cd yamare
vp install --frozen-lockfile
vp run dev:desktop
```

Sign in to a provider in Settings. A provider CLI you already use may be ready. Yamare starts with an empty profile. It leaves T3 Code projects, threads and settings in place.

## Install a build

For a personal Apple silicon preview, quit Yamare and run the following command in this checkout. It builds the committed revision, tests the packaged app in a disposable profile and installs **Yamare** in your Applications folder.

```sh
bash yamare/preview-mac.sh --install
```

Omit `--install` to build and test only. See [local previews](docs/operations/00_development.md#local-mac-preview) for safeguards and rollback.

The [Desktop workflow](https://github.com/richardamare/yamare/actions/workflows/ci.yml) builds preview installers for macOS on Apple silicon, Windows x64 and Linux x64. These are development artifacts. A preview has no automatic update feed.

When a signed build is available, download the Apple silicon DMG from [Yamare releases](https://github.com/richardamare/yamare/releases), open it and drag Yamare into Applications. Install the first signed build manually. Its updater uses this repository’s stable releases.

## Maintain Yamare

[Agent instructions](AGENTS.md) · [Nightly imports](docs/operations/upstream-sync.md) · [Release guide](docs/operations/03_release.md) · [Architecture](docs/internals/yamare.md)

This standalone repository keeps its own semantic version. It imports the latest published T3 Code nightly through a reviewed merge. Maintainers push verified changes directly to `master`. Public issues and pull requests are disabled. [Report a vulnerability privately](.github/SECURITY.md).

## Attribution

Yamare builds on the work of T3 Tools, Inc. and the [T3 Code contributors](https://github.com/pingdotgg/t3code/graphs/contributors). Its project sidebar, bot icons, task grouping, compact composer and migration approach adapt code from [Up.computer](https://github.com/krl-gr/upcomputer) by Kirill Gurianov. See the [MIT license](LICENSE), [Up.computer notice](third-party-licenses/upcomputer.txt) and [upstream trademark policy](TRADEMARK.md).
