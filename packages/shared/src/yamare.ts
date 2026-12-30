/** Keep the signed app, its URL handlers, and its on-disk identity stable across upstream merges. */
export const YAMARE = {
  name: "Yamare",
  bundleId: "io.github.richardamare.yamare",
  home: ".yamare",
  scheme: "yamare",
  devScheme: "yamare-dev",
  repository: "richardamare/yamare",
  triageCommand: "~/.yamare/bin/t3 triage",
} as const;

/** A CLI or desktop process may inherit the original app's profile from a parent agent. */
export function isUpstreamProfile(relativeToHome: string): boolean {
  return /^\.t3(?:[\\/](?:userdata|dev)(?:[\\/].*)?)?$/i.test(relativeToHome);
}
