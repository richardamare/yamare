# Install Yamare

Yamare runs on the computer that hosts your projects and coding agents. Its primary distribution target is Apple silicon. You can set up projects and write personal notes before connecting an agent.

## Desktop app

Download the Apple silicon DMG from [Yamare releases](https://github.com/richardamare/yamare/releases) when a signed release is available. Open it and drag **Yamare** into Applications. Launch Yamare from Applications. A new install has its own profile, independent of other coding apps.

Release downloads use the `Yamare-X.Y.Z-arm64.dmg` pattern. To verify a download manually, compare the output of `shasum -a 256` on the file against the release’s `SHA256SUMS`. Keep Gatekeeper enabled.

### Preview builds

[Desktop CI](https://github.com/richardamare/yamare/actions/workflows/ci.yml) builds short-lived development artifacts on macOS ARM64, Windows x64 and Linux x64. These previews have no public update feed. A preview downloaded from the web may be blocked by the operating system. For local testing on Apple silicon, [install the prerequisites](../operations/00_development.md#macos-dmg-prerequisites), quit Yamare and run `bash yamare/preview-mac.sh --install` from the repository. Open `~/Applications/Yamare.app`. See [local previews](../operations/00_development.md#local-mac-preview) for recovery. Replace a preview with the first official signed Yamare build manually.

### Windows and Linux

Windows previews use the NSIS installer. Linux previews use AppImage. The native CLI archive can also run the server on Linux ARM64. A Windows install can use the local Windows server. WSL bundling requires a matching Linux archive in the package build. See [the development guide](../operations/00_development.md).

## Providers

On the welcome page, check the installed providers, or open **Settings → Providers**. Authenticate the provider you intend to use. Existing CLI authentication may already be available. Model requests use that provider’s account, subscription or API terms.

For a first project, start with a single provider and a small read-only assignment. Add another provider when you want independent reviews or specialist roles. See [the project walkthrough](projects.md).

### Provider check timeouts

If readiness checks time out, check the CLI from a terminal on that host. A slow host can set `T3CODE_CODEX_PROBE_TIMEOUT_MS=60000` or `T3CODE_CLAUDE_PROBE_TIMEOUT_MS=60000` in the server’s environment and restart the server.

## Command line

The compatibility command is named `t3`. A Mac installation maintains a private launcher at `~/.yamare/bin/t3`. Use the full path if another app already provides `t3` on your PATH. Publishing that command to your shell is an explicit choice under **Settings → About**.

The CLI checks that a launcher points to its own downloaded runtime before updating or removing it. An uninstall request aimed at the original T3 Code profile stops without removing either installation. For a custom Yamare home, supply its exact path with `--base-dir`.

```sh
~/.yamare/bin/t3 --version
~/.yamare/bin/t3 --help
```

An independent server can use the matching `t3-X.Y.Z-PLATFORM` release archive and the included client, runtime dependencies and resource monitor. Verify it against `SHA256SUMS`, extract the entire directory and run the enclosed command in place. Keep client and server versions aligned. Automatic SSH bootstrap requires published CLI archives for the exact desktop version.

## Next steps

[Welcome](welcome-page.md) · [Coordinate a project](projects.md) · [Update Yamare](updating.md) · [Privacy](privacy.md)
