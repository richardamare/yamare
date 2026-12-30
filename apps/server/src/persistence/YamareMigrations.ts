import * as Effect from "effect/Effect";
import * as Migrator from "effect/sql/Migrator";
import * as SqlClient from "effect/sql/SqlClient";

// Adapted from Upcomputer's product/FeatureMigrations.ts (MIT, T3 Tools Inc. and Kirill Gurianov).
// Yamare's tables have their own history, so their versions never collide with upstream's ids.

const migrations = [
  {
    version: 1,
    name: "ProjectSpaces",
    run: Effect.fn("YamareMigrations.ProjectSpaces")(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`
        CREATE TABLE yamare_project_spaces (
          project_id TEXT PRIMARY KEY,
          revision INTEGER NOT NULL,
          updated_at TEXT NOT NULL,
          content_json TEXT NOT NULL
        )
      `;
      yield* sql`
        CREATE TABLE yamare_project_context_deliveries (
          provider_thread_id TEXT PRIMARY KEY,
          project_id TEXT NOT NULL,
          thread_id TEXT NOT NULL,
          native_thread_id TEXT NOT NULL,
          run_id TEXT NOT NULL,
          attempt_id TEXT NOT NULL,
          context_key TEXT NOT NULL,
          delivered_at TEXT NOT NULL
        )
      `;
      yield* sql`
        CREATE INDEX yamare_project_context_deliveries_project_idx
        ON yamare_project_context_deliveries(project_id)
      `;
    }),
  },
] as const;

const unsupported = (message: string) => new Migrator.MigrationError({ kind: "BadState", message });

/** Reads only. Fails when a newer Yamare, or another build, wrote the recorded history. */
export const pendingYamareMigrations = Effect.fn("YamareMigrations.pending")(function* () {
  const sql = yield* SqlClient.SqlClient;
  const tables = yield* sql`
    SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'yamare_migrations'
  `;
  if (tables.length === 0) return migrations;
  const applied = yield* sql<{ readonly version: number; readonly name: string }>`
    SELECT version, name FROM yamare_migrations ORDER BY version
  `;
  for (const [index, row] of applied.entries()) {
    const known = migrations[index];
    if (known === undefined) {
      return yield* unsupported(
        `This Yamare build does not support Yamare database migration ${row.version}_${row.name}. Start the build that wrote the database or update to a release that includes this migration.`,
      );
    }
    if (known.version !== row.version || known.name !== row.name) {
      return yield* unsupported(
        `This database's Yamare migration history would skip ${known.version}_${known.name} (recorded: ${row.version}_${row.name}). Start the build that wrote it.`,
      );
    }
  }
  return migrations.slice(applied.length);
});

export const runYamareMigrations = Effect.fn("YamareMigrations.run")(function* () {
  const sql = yield* SqlClient.SqlClient;
  const pending = yield* pendingYamareMigrations();
  if (pending.length === 0) return;
  yield* sql`
    CREATE TABLE IF NOT EXISTS yamare_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `;
  for (const migration of pending) {
    yield* sql.withTransaction(
      Effect.andThen(
        migration.run(),
        sql`INSERT INTO yamare_migrations (version, name)
          VALUES (${migration.version}, ${migration.name})`,
      ),
    );
  }
});
