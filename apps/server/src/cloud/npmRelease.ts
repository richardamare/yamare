import {
  ServerNpmReleaseError,
  ServerNpmReleaseInput,
  type ServerNpmRelease,
} from "@t3tools/contracts/server";
import {
  CLI_RELEASES_PAGE_URL,
  cliReleaseAssetUrl,
  npmReleaseDatabaseMigration,
} from "@t3tools/shared/cliRelease";
import * as Cache from "effect/Cache";
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as HttpClient from "effect/http/HttpClient";

const stable = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const decodeFeed = Schema.decodeUnknownEffect(
  Schema.Struct({
    version: Schema.String.check(Schema.isPattern(stable)),
    path: Schema.String,
    t3code: Schema.optionalKey(Schema.Unknown),
  }),
);
const decodeInput = Schema.decodeUnknownEffect(ServerNpmReleaseInput);

// Keep the existing RPC shape for remote clients. Yamare publishes the CLI alongside the
// signed app, so the updater's public manifest is authoritative for both. Never consult npm.
export class NpmRelease extends Context.Service<
  NpmRelease,
  {
    readonly get: (
      input: ServerNpmReleaseInput,
    ) => Effect.Effect<ServerNpmRelease | null, ServerNpmReleaseError>;
  }
>()("t3/cloud/npmRelease") {}

export const make = Effect.fn("NpmRelease.make")(function* () {
  const http = HttpClient.followRedirects(yield* HttpClient.HttpClient, 5);
  const cache = yield* Cache.makeWith(
    Effect.fn("NpmRelease.lookup")(function* (spec: string) {
      if (spec !== "latest" && !stable.test(spec)) return null;
      const url =
        spec === "latest"
          ? `${CLI_RELEASES_PAGE_URL}/latest/download/latest-mac.yml`
          : cliReleaseAssetUrl(spec, "latest-mac.yml");
      const unavailable = new ServerNpmReleaseError({
        reason: "Could not read the Yamare release manifest.",
      });
      return yield* Effect.gen(function* () {
        const response = yield* http.get(url);
        if (response.status === 404) return null;
        if (response.status !== 200) return yield* unavailable;
        const feed = yield* decodeFeed(yield* response.json);
        if (
          (spec !== "latest" && feed.version !== spec) ||
          feed.path !== `Yamare-${feed.version}-arm64.zip`
        )
          return yield* unavailable;
        const databaseMigration = npmReleaseDatabaseMigration(feed);
        return {
          version: feed.version,
          ...(databaseMigration === undefined ? {} : { databaseMigration }),
        };
      }).pipe(
        Effect.timeout(Duration.seconds(15)),
        Effect.mapError(() => unavailable),
      );
    }),
    {
      capacity: 32,
      timeToLive: (exit) => (Exit.isSuccess(exit) ? Duration.minutes(1) : Duration.zero),
    },
  );
  return NpmRelease.of({
    get: Effect.fn("NpmRelease.get")(function* (input) {
      const { spec } = yield* decodeInput(input).pipe(
        Effect.mapError(
          // oxlint-disable-next-line t3code/require-error-cause -- RPC wire error with no cause field; the reason already names the invalid input
          () => new ServerNpmReleaseError({ reason: "Invalid release version or track." }),
        ),
      );
      return yield* Cache.get(cache, spec);
    }),
  });
});

export const layer = Layer.effect(NpmRelease, make());
