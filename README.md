# Yamare

Yamare is a macOS app for running coding agents in your own projects. Use the same workspace to start a thread, review a diff, run a terminal, and hand work between providers.

**Yamare is an independent, unofficial project based on [T3 Code](https://github.com/pingdotgg/t3code). It is not affiliated with, endorsed by, or maintained by T3 Tools, Inc.**

## Run on Apple silicon

Install Git, [Vite+](https://viteplus.dev/guide/), Rust, and Xcode 26 or newer. Vite+ selects the versions of Node and pnpm pinned in this repository.

```sh
git clone https://github.com/richardamare/yamare.git
cd yamare
vp install --frozen-lockfile
vp run dev:desktop
```

Sign in to a provider in Settings. Development uses a separate profile. Installed builds use `~/.yamare` and their own Electron profile. Yamare does not migrate T3 Code projects, threads, or settings on first launch. Your provider CLIs may already be signed in.

## Install a release

When a signed build is available, download the Apple silicon DMG from [Yamare releases](https://github.com/richardamare/yamare/releases), open it, and drag Yamare into Applications. Updates come from this repository. Apple silicon is the first release target. The Windows and Linux builds share the same source.

## Work on Yamare

Read [the agent guide](AGENTS.md) before changing code. Keep the upstream history intact. Maintainers push verified changes directly to `master`. Public issues and pull requests are disabled. See [Contributing](CONTRIBUTING.md) and the [architecture overview](docs/internals/01_architecture.md).

## Attribution

The original source is by T3 Tools, Inc. and the [T3 Code contributors](https://github.com/pingdotgg/t3code/graphs/contributors). The source is available under the [MIT license](LICENSE). The [upstream trademark policy](TRADEMARK.md) covers the original project’s name and assets.
