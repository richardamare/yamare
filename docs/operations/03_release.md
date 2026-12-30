# Releasing Yamare

The [Desktop workflow](../../.github/workflows/ci.yml) verifies pushes to `master`. The [macOS release workflow](../../.github/workflows/release-macos.yml) publishes only when the maintainer runs it manually. A normal push, tag or nightly import never signs or publishes an app.

## Versions

[The upstream pin](../../yamare/upstream.json) records both the source revision and Yamare’s version. A published upstream nightly is an input to development. Desktop users follow the stable Yamare feed.

The provider manifest’s `t3CodeRange` refers to the engine shipped in that nightly. The server evaluates those rules against the pinned tag so a Yamare version bump cannot change which provider versions are supported.

| Change in a single import | Yamare change from 2.4.7 |
| ------------------------- | ------------------------ |
| Same tag and commit       | 2.4.7                    |
| New build, date or patch  | 2.4.8                    |
| New minor                 | 2.5.0                    |
| New major                 | 3.0.0                    |

An import increments once even if several nightlies were skipped. For a Yamare-only release, use `node yamare/version.mjs bump patch`, `minor` or `major` as appropriate. The script updates the pin and the four public-facing package versions together. Check the result with `node yamare/version.mjs current` and `node yamare/sync.mjs verify`. Preview builds use an additional date and unique run number. Every published stable version must be greater than all existing stable tags.

## One-time Apple setup

1. Obtain a [Developer ID Application certificate](https://developer.apple.com/help/account/certificates/create-developer-id-certificates) and export its certificate and private key together as a password-protected PKCS#12 file. An Apple Development identity cannot sign a distribution build.
2. Create an App Store Connect team API key with access to [Apple notarization](https://developer.apple.com/documentation/security/customizing-the-notarization-workflow). Retain the private key securely. Obtain its key ID and issuer ID from the same team.
3. In the repository’s [deployment environments](https://github.com/richardamare/yamare/settings/environments), configure `macos-release` for `master` only. Require a maintainer’s approval, permit the sole maintainer to review their own dispatch and disallow administrator bypass. Store the five entries below **only in that environment**.

| Environment secret | Value                                                                  |
| ------------------ | ---------------------------------------------------------------------- |
| `CSC_LINK`         | Base64 of the .p12 file, one line, without a data URL prefix           |
| `CSC_KEY_PASSWORD` | Password used to export that .p12                                      |
| `APPLE_API_KEY`    | Raw multiline contents of the .p8 file including the header and footer |
| `APPLE_API_KEY_ID` | App Store Connect key ID                                               |
| `APPLE_API_ISSUER` | App Store Connect issuer ID                                            |

Keep the files outside the checkout. Never put their contents in chat, a GitHub Actions input, an artifact, a build log or a checked-in environment file. A regular Developer ID build uses [Yamare’s entitlements](../../yamare/entitlements.mac.plist) and needs no hosted service, Clerk key or passkey provisioning profile.

## Publish from the tested revision

1. Review the version, source pin, signing scripts, release workflow and dependency changes. Push the verified commit directly to `master` and wait for every [Desktop job](https://github.com/richardamare/yamare/actions/workflows/ci.yml) on this revision to succeed.
2. Open [Release Yamare for macOS](https://github.com/richardamare/yamare/actions/workflows/release-macos.yml). Select `master` and enter the current Yamare version without a `v`. Approve the environment only for the intended SHA.
3. The workflow builds the app and matching CLI archives. It signs and notarizes the Apple silicon app, disk image and macOS CLI. It validates the app identity, runtime entitlements, ticket, update configuration and Gatekeeper assessment. It launches the installer and CLI without signing credentials. The signing job has read-only repository access.
4. The publication job receives no Apple secrets. It checks the signed hashes and the final allowlist, builds `SHA256SUMS`, uploads to a draft, compares GitHub’s asset digests and verifies the branch head again. Only then does it publish `vX.Y.Z`. A retry can resume a matching machine-created draft. Investigate unrelated drafts and releases manually.
5. On another Mac, open the downloaded DMG and drag Yamare into Applications. Start the app, connect a provider and verify a local project, dictation and an authenticated SSH connection. Keep a test project for the next update.

## Release contents and acceptance

The installer is `Yamare-X.Y.Z-arm64.dmg`. The updater uses `latest-mac.yml`, `Yamare-X.Y.Z-arm64.zip` and its `.blockmap`. The stable GitHub feed and app identity `io.github.richardamare.yamare` must remain unchanged across releases. The same feed includes the highest database migration supported by the server, so remote hosts can check compatibility using Yamare’s release. The signed ZIP contains the stapled app. The DMG has its own staple. Hashes are calculated after stapling.

The four CLI downloads use `t3-X.Y.Z-{darwin-arm64,linux-x64,linux-arm64}.tar.gz` and `t3-X.Y.Z-win32-x64.zip`. The protocol expects those names. Linux and Windows CLI archives are checksum-verified. This workflow publishes no Windows or Linux desktop installer. Their unsigned installers are available as short-lived CI artifacts.

The first signed install is manual, including for preview users. Prove automatic updates with **two real signed releases** using the same Developer ID team. Leave the older release open on an unmetered connection, publish the next version, check the download, quit normally, reopen, verify the newer version under About and confirm the same project and task survived. Also exercise the manual update action. An unsigned smoke test cannot establish this result.

## Recovery

- If the branch advances, rerun Desktop on the new revision and dispatch that revision after review.
- Missing credentials, an invalid identity, a rejected notarization, incomplete uploads or smoke failures must stop publication. Inspect the failed job and fix the cause. Never relax verification to unblock a release.
- If an already published version is defective, revert the change in source, bump Yamare and release a newer signed version. Preserve published tags and assets.

See [nightly imports](upstream-sync.md) and [development builds](00_development.md).
