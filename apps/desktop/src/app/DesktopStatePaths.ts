import { isUpstreamProfile, YAMARE } from "@t3tools/shared/yamare";
import * as Option from "effect/Option";
import type * as Path from "effect/Path";

export type JoinPath = (first: string, ...segments: string[]) => string;

function normalizeConfiguredBaseDir(t3Home: Option.Option<string>): Option.Option<string> {
  if (Option.isNone(t3Home)) {
    return Option.none();
  }
  const trimmed = t3Home.value.trim();
  return trimmed.length > 0 ? Option.some(trimmed) : Option.none();
}

function resolveDesktopBaseDir(input: {
  readonly homeDirectory: string;
  readonly joinPath: JoinPath;
  readonly t3Home: Option.Option<string>;
}): string {
  const configured = input.t3Home;
  if (Option.isNone(configured)) return input.joinPath(input.homeDirectory, YAMARE.home);
  const baseDir = configured.value;
  // Same rule as the server's resolveBaseDir, or the two would keep their state in different folders.
  if (baseDir === "~") return input.homeDirectory;
  if (baseDir.startsWith("~/") || baseDir.startsWith("~\\")) {
    return input.joinPath(input.homeDirectory, baseDir.slice(2));
  }
  return baseDir;
}

export type DesktopHomePath = Pick<Path.Path, "join" | "resolve" | "relative">;

/** Pre-ready Linux settings, AppImage handlers and the app must agree on the same home. */
export function resolveDesktopHome(input: {
  readonly homeDirectory: string;
  readonly path: DesktopHomePath;
  readonly t3Home: Option.Option<string>;
}) {
  const { homeDirectory, path } = input;
  const t3Home = normalizeConfiguredBaseDir(input.t3Home);
  const baseDir = resolveDesktopBaseDir({ homeDirectory, joinPath: path.join, t3Home });
  if (isUpstreamProfile(path.relative(homeDirectory, path.resolve(baseDir)))) {
    return { baseDir: path.join(homeDirectory, YAMARE.home), t3Home: Option.none<string>() };
  }
  return { baseDir, t3Home };
}

export function resolveDesktopStateDir(input: {
  readonly baseDir: string;
  readonly isDevelopment: boolean;
  readonly joinPath: JoinPath;
  readonly t3Home: Option.Option<string>;
}): string {
  const useDevSubdir =
    input.isDevelopment && Option.isNone(normalizeConfiguredBaseDir(input.t3Home));
  return input.joinPath(input.baseDir, useDevSubdir ? "dev" : "userdata");
}
