import type {
  ProjectId,
  ProviderThreadId,
  RunAttemptId,
  RunId,
  ThreadId,
} from "@t3tools/contracts/baseSchemas";
import {
  ProjectSpaceConflictError,
  ProjectSpaceContent,
  ProjectSpaceGetError,
  ProjectSpaceInvalidThreadError,
  ProjectSpaceNotFoundError,
  ProjectSpaceSaveError,
  ProjectSpaceStorageError,
  type ProjectSpace,
  type ProjectSpaceSaveInput,
} from "@t3tools/contracts/projectSpace";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import * as Context from "effect/Context";
import * as Digest from "effect/crypto/Digest";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Hex from "effect/encoding/Hex";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";

import { PROJECT_CONTEXT_REMOVED, renderProjectContext } from "./projectSpaceContext.ts";

export interface ProjectTurnContext {
  /** Empty when the user set nothing that applies to the thread. */
  readonly text: string;
  readonly key: string;
}

export interface ProjectContextDelivery {
  readonly projectId: ProjectId;
  readonly threadId: ThreadId;
  readonly providerThreadId: ProviderThreadId;
  readonly nativeThreadId: string;
  readonly runId: RunId;
  readonly attemptId: RunAttemptId;
  readonly key: string;
  /** When the turn started: a compaction since then may have dropped the context. */
  readonly startedAt: DateTime.Utc;
}

/** The instructions, knowledge, roles and tasks a user keeps for each project. */
export class ProjectSpaces extends Context.Service<
  ProjectSpaces,
  {
    /** Leaves out threads that were deleted or moved to another project since the last save. */
    readonly get: (projectId: ProjectId) => Effect.Effect<ProjectSpace, ProjectSpaceGetError>;
    readonly save: (
      input: ProjectSpaceSaveInput,
    ) => Effect.Effect<ProjectSpace, ProjectSpaceSaveError>;
    readonly turnContext: (input: {
      readonly projectId: ProjectId;
      readonly threadId: ThreadId;
      readonly quote: (text: string) => string;
    }) => Effect.Effect<ProjectTurnContext, ProjectSpaceStorageError>;
    /** The part of `context` the native conversation does not already hold. */
    readonly undelivered: (input: {
      readonly projectId: ProjectId;
      readonly providerThreadId: ProviderThreadId;
      readonly nativeThreadId: string | undefined;
      readonly context: ProjectTurnContext;
    }) => Effect.Effect<string, ProjectSpaceStorageError>;
    readonly recordDelivery: (
      input: ProjectContextDelivery,
    ) => Effect.Effect<void, ProjectSpaceStorageError>;
  }
>()("t3/project/ProjectSpaces") {}

const EMPTY: ProjectSpaceContent = {
  instructions: "",
  knowledge: [],
  coordinatorThreadId: null,
  assistants: [],
  tasks: [],
};

const ContentJson = Schema.fromJsonString(ProjectSpaceContent);
const encodeContent = Schema.encodeEffect(ContentJson);
const decodeContent = Schema.decodeUnknownEffect(ContentJson);
const isGetError = Schema.is(ProjectSpaceGetError);
const isSaveError = Schema.is(ProjectSpaceSaveError);

const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const crypto = yield* Digest.Digest;

  const requireProject = Effect.fnUntraced(function* (projectId: ProjectId) {
    const rows = yield* sql`
      SELECT 1 FROM projection_projects WHERE project_id = ${projectId} AND deleted_at IS NULL
    `;
    if (rows.length === 0) return yield* new ProjectSpaceNotFoundError({ projectId });
  });

  const read = Effect.fnUntraced(function* (projectId: ProjectId) {
    const [row] = yield* sql<{
      readonly revision: number;
      readonly updatedAt: string;
      readonly content: string;
    }>`
      SELECT revision, updated_at AS "updatedAt", content_json AS "content"
      FROM yamare_project_spaces WHERE project_id = ${projectId}
    `;
    if (row === undefined) return { revision: 0, updatedAt: null, content: EMPTY };
    return { ...row, content: yield* decodeContent(row.content) };
  });

  /** The project's live threads among those the content names, and whether each is a child. */
  const namedThreads = Effect.fnUntraced(function* (
    projectId: ProjectId,
    { coordinatorThreadId, assistants, tasks }: ProjectSpaceContent,
  ) {
    const ids = new Set(
      [coordinatorThreadId, ...assistants, ...tasks].flatMap((entry) => {
        const id = typeof entry === "string" || entry === null ? entry : entry.threadId;
        return id === null ? [] : [id];
      }),
    );
    if (ids.size === 0) return new Map<string, { isChild: boolean; archived: boolean }>();
    const rows = yield* sql<{
      readonly id: string;
      readonly isChild: number;
      readonly archived: number;
    }>`
      SELECT thread_id AS "id", archived_at IS NOT NULL AS "archived",
        (json_extract(payload_json, '$.lineage.relationshipToParent') IS 'subagent'
          OR json_extract(payload_json, '$.delegatedFrom') IS NOT NULL) AS "isChild"
      FROM orchestration_v2_projection_threads
      WHERE project_id = ${projectId} AND deleted_at IS NULL AND ${sql.in("thread_id", [...ids])}
    `;
    return new Map(
      rows.map((row) => [row.id, { isChild: row.isChild === 1, archived: row.archived === 1 }]),
    );
  });

  const get: ProjectSpaces["Service"]["get"] = Effect.fn("ProjectSpaces.get")(
    function* (projectId) {
      yield* requireProject(projectId);
      const { content, revision, updatedAt } = yield* read(projectId);
      const threads = yield* namedThreads(projectId, content);
      const { coordinatorThreadId } = content;
      return {
        projectId,
        revision,
        updatedAt,
        ...content,
        coordinatorThreadId:
          coordinatorThreadId !== null && threads.get(coordinatorThreadId)?.archived === false
            ? coordinatorThreadId
            : null,
        assistants: content.assistants.filter(({ threadId }) => threads.has(threadId)),
        tasks: content.tasks.map((task) =>
          task.threadId === null || threads.has(task.threadId) ? task : { ...task, threadId: null },
        ),
      };
    },
    (effect, projectId) =>
      effect.pipe(
        NodeSqliteClient.readOnly,
        Effect.mapError((cause) =>
          isGetError(cause)
            ? cause
            : new ProjectSpaceStorageError({ projectId, operation: "read", cause }),
        ),
      ),
  );

  const requireValidThreads = Effect.fnUntraced(function* (
    projectId: ProjectId,
    content: ProjectSpaceContent,
  ) {
    const threads = yield* namedThreads(projectId, content);
    const reject = (
      threadId: ThreadId,
      reason: ProjectSpaceInvalidThreadError["reason"],
    ): Effect.Effect<never, ProjectSpaceInvalidThreadError> =>
      Effect.fail(new ProjectSpaceInvalidThreadError({ projectId, threadId, reason }));
    const { coordinatorThreadId } = content;
    const roles = content.assistants.map(({ threadId }) => threadId);
    if (coordinatorThreadId !== null) {
      if (roles.includes(coordinatorThreadId)) {
        return yield* reject(coordinatorThreadId, "duplicate-role");
      }
      roles.push(coordinatorThreadId);
    }
    for (const threadId of roles) {
      const thread = threads.get(threadId);
      if (thread === undefined || (threadId === coordinatorThreadId && thread.archived)) {
        return yield* reject(threadId, "not-in-project");
      }
      if (thread.isChild) return yield* reject(threadId, "child-thread");
    }
    for (const { threadId } of content.tasks) {
      if (threadId !== null && !threads.has(threadId)) {
        return yield* reject(threadId, "not-in-project");
      }
    }
  });

  const save: ProjectSpaces["Service"]["save"] = Effect.fn("ProjectSpaces.save")(
    function* ({ projectId, expectedRevision, ...content }) {
      const updatedAt = DateTime.formatIso(yield* DateTime.now);
      const encoded = yield* encodeContent(content);
      const revision = expectedRevision + 1;
      yield* sql.withTransaction(
        Effect.gen(function* () {
          yield* requireProject(projectId);
          const [stored] = yield* sql<{ readonly revision: number }>`
            SELECT revision FROM yamare_project_spaces WHERE project_id = ${projectId}
          `;
          const currentRevision = stored?.revision ?? 0;
          if (currentRevision !== expectedRevision) {
            return yield* new ProjectSpaceConflictError({
              projectId,
              expectedRevision,
              currentRevision,
            });
          }
          yield* requireValidThreads(projectId, content);
          yield* sql`
            INSERT INTO yamare_project_spaces (project_id, revision, updated_at, content_json)
            VALUES (${projectId}, ${revision}, ${updatedAt}, ${encoded})
            ON CONFLICT (project_id) DO UPDATE SET
              revision = excluded.revision,
              updated_at = excluded.updated_at,
              content_json = excluded.content_json
          `;
        }),
      );
      return { projectId, revision, updatedAt, ...content };
    },
    (effect, { projectId }) =>
      effect.pipe(
        Effect.mapError((cause) =>
          isSaveError(cause)
            ? cause
            : new ProjectSpaceStorageError({ projectId, operation: "save", cause }),
        ),
      ),
  );

  const turnContext: ProjectSpaces["Service"]["turnContext"] = Effect.fn(
    "ProjectSpaces.turnContext",
  )(
    function* ({ projectId, threadId, quote }) {
      const { content } = yield* read(projectId).pipe(NodeSqliteClient.readOnly);
      const text = renderProjectContext(content, threadId, quote);
      if (text === "") return { text, key: "" };
      const digest = yield* crypto.digest(Digest.sha256, new TextEncoder().encode(text));
      return { text, key: Hex.encode(digest) };
    },
    (effect, { projectId }) =>
      effect.pipe(
        Effect.mapError(
          (cause) => new ProjectSpaceStorageError({ projectId, operation: "read", cause }),
        ),
      ),
  );

  const undelivered: ProjectSpaces["Service"]["undelivered"] = Effect.fn(
    "ProjectSpaces.undelivered",
  )(
    function* ({ providerThreadId, nativeThreadId, context }) {
      if (nativeThreadId === undefined) return context.text;
      const [delivery] = yield* sql<{ readonly key: string; readonly kept: number }>`
        SELECT delivery.context_key AS "key",
          EXISTS (
            SELECT 1 FROM orchestration_v2_projection_runs AS run
            JOIN orchestration_v2_projection_provider_turns AS turn
              ON turn.run_attempt_id = delivery.attempt_id
            WHERE run.run_id = delivery.run_id AND run.status <> 'rolled_back'
              AND json_extract(turn.payload_json, '$.promptDropped') IS NOT 1
          ) AND NOT EXISTS (
            SELECT 1 FROM orchestration_v2_projection_turn_items AS item
            WHERE item.thread_id = delivery.thread_id AND item.type = 'compaction'
              AND item.status <> 'failed' AND item.updated_at >= delivery.delivered_at
              AND (item.provider_thread_id IS NULL
                OR item.provider_thread_id = delivery.provider_thread_id)
          ) AS "kept"
        FROM yamare_project_context_deliveries AS delivery
        WHERE delivery.provider_thread_id = ${providerThreadId}
          AND delivery.native_thread_id = ${nativeThreadId}
      `;
      if (delivery === undefined) return context.text;
      if (delivery.key === context.key && delivery.kept === 1) return "";
      return context.text === "" ? PROJECT_CONTEXT_REMOVED : context.text;
    },
    (effect, { projectId }) =>
      effect.pipe(
        Effect.mapError(
          (cause) => new ProjectSpaceStorageError({ projectId, operation: "read", cause }),
        ),
      ),
  );

  const recordDelivery: ProjectSpaces["Service"]["recordDelivery"] = Effect.fn(
    "ProjectSpaces.recordDelivery",
  )(function* (input) {
    const { projectId } = input;
    // The turn may outlive its project, whose rows are gone by then.
    yield* sql`
      INSERT INTO yamare_project_context_deliveries (
        provider_thread_id, project_id, thread_id, native_thread_id, run_id, attempt_id,
        context_key, delivered_at
      )
      SELECT ${input.providerThreadId}, ${projectId}, ${input.threadId}, ${input.nativeThreadId},
        ${input.runId}, ${input.attemptId}, ${input.key}, ${DateTime.formatIso(input.startedAt)}
      WHERE NOT EXISTS (
        SELECT 1 FROM projection_projects
        WHERE project_id = ${projectId} AND deleted_at IS NOT NULL
      )
      ON CONFLICT (provider_thread_id) DO UPDATE SET
        project_id = excluded.project_id,
        thread_id = excluded.thread_id,
        native_thread_id = excluded.native_thread_id,
        run_id = excluded.run_id,
        attempt_id = excluded.attempt_id,
        context_key = excluded.context_key,
        delivered_at = excluded.delivered_at
    `.pipe(
      Effect.mapError(
        (cause) => new ProjectSpaceStorageError({ projectId, operation: "save", cause }),
      ),
    );
  });

  return ProjectSpaces.of({ get, save, turnContext, undelivered, recordDelivery });
});

export const layer = Layer.effect(ProjectSpaces, make);
