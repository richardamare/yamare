/** Keep the signed app, its URL handlers, and its on-disk identity stable across upstream merges. */
export const YAMARE = {
  name: "Yamare",
  bundleId: "io.github.richardamare.yamare",
  home: ".yamare",
  scheme: "yamare",
  devScheme: "yamare-dev",
  repository: "richardamare/yamare",
} as const;
