import { expect, it } from "@effect/vitest";
import { ServerNpmReleaseError } from "@t3tools/contracts/server";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as Result from "effect/Result";
import * as TestClock from "effect/testing/TestClock";
import * as NpmRelease from "./npmRelease.ts";

const manifest = {
  version: "2.7.4",
  path: "Yamare-2.7.4-arm64.zip",
  t3code: { databaseMigration: 191 },
};
const makeService = (respond: (url: string) => Response) =>
  NpmRelease.make().pipe(
    Effect.provideService(
      HttpClient.HttpClient,
      HttpClient.make((request) =>
        Effect.succeed(HttpClientResponse.fromWeb(request, respond(request.url))),
      ),
    ),
  );

it.effect("uses Yamare's stable feed for the desktop and remote hosts, caching for a minute", () =>
  Effect.gen(function* () {
    const urls: string[] = [];
    const service = yield* makeService((url) => {
      urls.push(url);
      return Response.json(manifest);
    });
    const expected = { version: manifest.version, databaseMigration: 191 };
    expect(yield* service.get({ spec: "latest" })).toEqual(expected);
    expect(yield* service.get({ spec: "latest" })).toEqual(expected);
    expect(yield* service.get({ spec: manifest.version })).toEqual(expected);
    yield* TestClock.adjust("1 minute");
    expect(yield* service.get({ spec: "latest" })).toEqual(expected);
    const root = "https://github.com/richardamare/yamare/releases";
    expect(urls).toEqual([
      `${root}/latest/download/latest-mac.yml`,
      `${root}/download/v2.7.4/latest-mac.yml`,
      `${root}/latest/download/latest-mac.yml`,
    ]);
  }),
);

it.effect(
  "distinguishes an unpublished version from a failure and skips upstream track lookups",
  () =>
    Effect.gen(function* () {
      const urls: string[] = [];
      const service = yield* makeService((url) => {
        urls.push(url);
        return new Response(null, { status: 404 });
      });
      for (const spec of ["nightly", "2.7.5-preview.1", "9.9.9"]) {
        expect(yield* service.get({ spec })).toBeNull();
      }
      const invalid = yield* service.get({ spec: "../private" }).pipe(Effect.result);
      expect(Result.isFailure(invalid)).toBe(true);
      expect(urls).toEqual([
        "https://github.com/richardamare/yamare/releases/download/v9.9.9/latest-mac.yml",
      ]);
    }),
);

it.effect(
  "rejects foreign, mismatched and malformed assets and retries errors without leaking data",
  () =>
    Effect.gen(function* () {
      const responses = [
        new Response("sensitive", { status: 500 }),
        new Response("sensitive"),
        Response.json({ ...manifest, path: "Other-2.7.4-arm64.zip" }),
        Response.json({ version: "2.7.5", path: "Yamare-2.7.5-arm64.zip" }),
        Response.json({ version: "2.7.4-nightly.1", path: "Yamare-2.7.4-nightly.1-arm64.zip" }),
      ];
      const service = yield* makeService(() => responses.shift() ?? Response.json(manifest));
      const requested = { spec: manifest.version };
      const count = responses.length;
      for (let i = 0; i < count; i++) {
        const result = yield* service.get(requested).pipe(Effect.result);
        expect(Result.isFailure(result)).toBe(true);
        if (Result.isFailure(result)) {
          expect(result.failure).toBeInstanceOf(ServerNpmReleaseError);
          expect(result.failure.message).not.toContain("sensitive");
        }
      }
      expect(yield* service.get(requested)).toEqual({ version: "2.7.4", databaseMigration: 191 });
    }),
);

it.effect("bounds the time allowed to read the response body", () =>
  Effect.gen(function* () {
    const service = yield* makeService(() => new Response(new ReadableStream()));
    const stalled = yield* service.get({ spec: "latest" }).pipe(Effect.result, Effect.forkChild);
    yield* TestClock.adjust("15 seconds");
    expect(Result.isFailure(yield* Fiber.join(stalled))).toBe(true);
  }),
);
