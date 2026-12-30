# Updating Yamare

Official signed Mac installations follow [Yamare’s stable releases](https://github.com/richardamare/yamare/releases). The upstream nightly named in the repository is a source revision. The installed app uses Yamare’s version and update feed.

## Check for updates

Check **Settings → About** for the running version and available update actions. A signed installation can download and prepare updates automatically on an unmetered connection. You can install a ready update when convenient. Quit normally and reopen the app to verify the version.

## Previews and first install

Unsigned development builds and previews do not subscribe to the stable feed. Download the first signed DMG and install Yamare from it. Leave your data directory in place when replacing the application.

## Remote environments

A remote environment runs its own server. Automatic SSH setup and server updates need the matching CLI archive and checksum manifest in the same Yamare release. Check the environment’s version, provider authentication and connection if a worker fails to launch. For an unpublished preview, use a matching source build on the host.

## Troubleshooting

- If updates are unavailable, check whether you are running a preview, a development build, a managed installation or a package without a feed.
- A download can wait for an unmetered connection. Keep a working release installed while investigating failures.
- Use only Yamare’s own downloads. Preserve your profile when reinstalling. Never replace an update feed with another app’s release URL.

See [installation](install.md) and [release verification](../operations/03_release.md).
