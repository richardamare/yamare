import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as SqlClient from "effect/sql/SqlClient";

import { BUILD_MIGRATION_HEAD, runMigrations } from "./Migrations.ts";
import * as SqlitePersistence from "./Sqlite.ts";
import { pendingYamareMigrations } from "./YamareMigrations.ts";

const upstreamHead = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const [row] = yield* sql<{ readonly id: number }>`
    SELECT MAX(migration_id) AS id FROM effect_sql_migrations
  `;
  return row?.id;
});

it.effect("keeps its own history, so upstream's migration ids stay untouched", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    assert.deepStrictEqual(yield* pendingYamareMigrations(), []);
    assert.deepStrictEqual(yield* sql`SELECT version, name FROM yamare_migrations`, [
      { version: 1, name: "ProjectSpaces" },
    ]);
    assert.equal(yield* upstreamHead, BUILD_MIGRATION_HEAD);
  }).pipe(Effect.provide(SqlitePersistence.layerMemory)),
);

it.effect("adds its tables when a server opens a database already at upstream's head", () =>
  Effect.gen(function* () {
    const directory = yield* (yield* FileSystem.FileSystem).makeTempDirectoryScoped();
    const file = (yield* Path.Path).join(directory, "state.sqlite");
    const open = <A, E>(effect: Effect.Effect<A, E, SqlClient.SqlClient>) =>
      effect.pipe(Effect.provide(SqlitePersistence.layerFromPath(file), { local: true }));
    yield* runMigrations({ toMigrationInclusive: BUILD_MIGRATION_HEAD }).pipe(
      Effect.andThen(pendingYamareMigrations()),
      Effect.tap((pending) => Effect.sync(() => assert.lengthOf(pending, 1))),
      Effect.provide(NodeSqliteClient.layer({ filename: file })),
    );

    yield* open(
      Effect.flatMap(
        SqlClient.SqlClient,
        (sql) => sql`INSERT INTO yamare_project_spaces VALUES ('kept', 1, 'now', '{}')`,
      ),
    );
    const kept = yield* open(
      Effect.flatMap(SqlClient.SqlClient, (sql) => sql`SELECT 1 FROM yamare_project_spaces`),
    );
    assert.lengthOf(kept, 1);
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

it.effect("refuses a database a newer Yamare wrote", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`INSERT INTO yamare_migrations (version, name) VALUES (2, 'Future')`;
    const failure = yield* runMigrations().pipe(Effect.flip);
    assert.include(failure.message, "2_Future");
  }).pipe(Effect.provide(SqlitePersistence.layerMemory)),
);
