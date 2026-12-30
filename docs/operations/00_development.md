# Developing Yamare

## First checkout

Install Git, [Vite+](https://viteplus.dev/guide/) and Rust. On macOS use Xcode 26 or newer for packaging. Vite+ selects the pinned Node and pnpm versions. On Windows include `-c core.longpaths=true` after `git clone`.

```sh
git clone https://github.com/richardamare/yamare.git
cd yamare
vp install --frozen-lockfile
node yamare/sync.mjs verify
vp run dev:desktop
```

Read [AGENTS.md](../../AGENTS.md) and [the project implementation guide](../internals/yamare.md). Work directly on `master`. Pull from `origin` with `git pull --ff-only origin master`. Import upstream through [the nightly procedure](./upstream-sync.md).

## Running dev servers

- `vp run dev:desktop` opens Electron. `vp run dev` runs the server and web client. `vp run dev:server` and `vp run dev:web` run individual components.
- Use `vp run dev:desktop --home-dir /path/to/empty-test-profile` to isolate a session. Plain clones default to `~/.yamare/dev`. Linked worktrees default to their own `.t3` directory. Leave `T3CODE_DEV_SEED` unset to start with an empty database. Never test against the installed profile.
- [Project actions](../../t3.json) include installation for new worktrees, desktop and web dev servers, focused project tests, change checks and nightly status. Worktree setup installs the lockfile without linking credentials from another checkout. Its status markers live in `.t3/`.
- Read ports from the dev runner output. Leave `VITE_HTTP_URL` and `VITE_WS_URL` unset. Vite proxies local API and WebSocket traffic. Share only on request and treat pairing URLs as credentials.
- A first run can build the resource monitor with Cargo. Use `vp run profile:startup` to capture the first 20 seconds of Node processes under `.t3/startup-profiles/`.

### Measure history reads locally

Set `T3CODE_DEBUG_HISTORY_READS=1` in the **server process** environment and restart that server. For a managed service, put the line in `service.env` under its Yamare home. Only the exact value `1` enables the probe. Unset it and restart to stop. Existing files remain on disk.

Each minute and on clean shutdown, the server appends one aggregate to `debug/history-reads.ndjson` next to the database, with up to three numbered backups at 4 MiB per file. The probe has no upload path. It keeps source thread IDs in memory for a batched read-only lookup. It writes no IDs, titles, search terms, commands, tool names or content.

- `requests` counts calls by route. `open` counts accepted client open signals and skips receipt replays and plain read marks. Windows, snapshots, history and work pages can load automatically.
- `groups` counts rows by route, item kind, source thread (root, fork or subagent), item age and thread inactivity. Both ages use last update time. Inherited rows count against their source. Tasks delegated from a linked environment count as subagents. If the thread changed after the first read in a group, inactivity is unknown.
- `outputs` counts command and tool rows with output present on detail requests, completed command subscriptions and exports. Completed command subscriptions include guest reads and count the text returned. Results can be clipped. Keep exports separate. Agent rows count after response limits, task result lookups count internal reads, and handoffs count selected rows before delivery.
- Check `droppedRows`, `lostIntervals`, missing time ranges and unknown groups before using a low count. The probe limits each batch to 4,096 distinct counter keys. It cannot see local cache hits, prove a person read an output, or establish that deletion is safe.

### Replay provider

`vp run dev` registers `Replay (dev)` ([dev-replay-agent.ts](../../apps/server/scripts/dev-replay-agent.ts)), a local ACP agent that streams recorded transcripts without calling a paid model. Add scenarios under `SCENARIOS` pointing at a generic ACP fixture (`registry_transcript.ndjson`) or a file in `apps/server/scripts/dev-replay`.

Subagents and background shells only exist on ACP v2. To see them, add another local ACP agent in Settings → Providers with command `node` and arguments `apps/server/scripts/dev-replay-agent.ts --acp-v2` (absolute path), then pick its `Subagents` or `Background shell` model.

### Reusable dev credential

Only use this on a hostname where you trust every service (browsers share cookies across ports on the same hostname). Generate one secret once and put it in this checkout’s ignored `.env` file:

```sh
openssl rand -hex 32
# Add to .env: T3CODE_DEV_AUTH_TOKEN=<value>
```

Restart `vp run dev --share` and open its printed pairing URL once per browser profile. Never commit or publish the token or startup URLs. Desktop and non-dev servers ignore it; see [environment auth](../internals/04_environment-auth.md#reusable-dev-credential).

## Checks

From the repository root, run `node --test yamare/*.test.mjs` and `bash yamare/test.sh` for the focused distribution checks. Use `vp run check <paths>` for formatting, types, lint and Effect rules. Use `vp test run <files>` for unit tests. Run browser tests in `apps/web` with `vp test run --project browser --maxWorkers=2 src/yamare/Workspace.browser.test.tsx`.

Stage the intended changes, then run `vp run check:changed origin/master --concurrency 1`. See the [Desktop workflow](../../.github/workflows/ci.yml) for hosted checks and platform packaging.

## Desktop artifacts

Local development builds write to `release/`. Run the command for your platform.

```sh
vp run dist:desktop:dmg:arm64
vp run dist:desktop:linux
vp run dist:desktop:win
# Linux ARM64: vp run dist:desktop:artifact --platform linux --target AppImage --arch arm64
```

Run `vp run dist:desktop:artifact --help` for `--arch`, `--signed`, and `--keep-stage`.

### Linux AppImage prerequisites

Build on Linux (the browser-secret helper links against `libsecret`). Install Rust stable (`rustup`), C/C++ build tools, `libsecret` dev headers, `pkg-config`, ImageMagick, and Electron runtime libs (`gtk3`, `nss`, `alsa`, `gbm`):

```sh
# Ubuntu 24.04 / Debian 13 (on 22.04/Debian 12 use libgtk-3-0 and libasound2)
sudo apt-get install build-essential libsecret-1-dev pkg-config imagemagick libgtk-3-0t64 libnss3 libasound2t64 libgbm1

# Fedora
sudo dnf install gcc gcc-c++ make libsecret-devel pkgconf-pkg-config ImageMagick gtk3 nss alsa-lib mesa-libgbm

# Arch
sudo pacman -S base-devel libsecret pkgconf imagemagick gtk3 nss alsa-lib mesa
```

### macOS DMG prerequisites

Install Xcode, its command line tools and Rust. For cross-architecture builds, install the matching Rust targets.

```sh
rustup target add aarch64-apple-darwin x86_64-apple-darwin
```

### Local Mac preview

From a trusted checkout on Apple silicon, run `bash yamare/preview-mac.sh` to build and test the current commit. The script makes a temporary local clone, installs the frozen lockfile, gives the preview its own version and launches the disk image using an empty test profile. The DMG, ZIP, checksums and commit ID go under `release/preview/<version>/`. Local edits and untracked files stay out of the build.

Quit Yamare and run `bash yamare/preview-mac.sh --install` to include installation. The script validates the app identity and ad hoc signature and installs `~/Applications/Yamare.app`. It refuses to replace a signed release, a different app or a symlink. If you have a system-wide copy in `/Applications`, use the build-only command. The first signed release requires a manual installation.

An update saves the previous verified preview as `previous.zip` beside the new artifacts. For recovery, quit Yamare, back up your profile, move the new app aside and extract the old ZIP with `ditto -x -k previous.zip "$HOME/Applications"`. First check whether the prior build can read the current database schema. Restoring an app never downgrades a database automatically.

### Windows installer prerequisites

Install Rust, Python 3, and Visual Studio Build Tools (**Desktop development with C++**, Windows SDK, MSVC build tools, Spectre-mitigated libraries), then add the Rust target:

```powershell
rustup target add x86_64-pc-windows-msvc   # or aarch64-pc-windows-msvc
```

A Windows installer with WSL support needs a matching Linux CLI archive passed via `--wsl-runtime`. The standard Windows preview runs its server on Windows. The [release guide](./03_release.md) covers Apple signing, notarization and updates.
