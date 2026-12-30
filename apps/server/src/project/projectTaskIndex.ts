import type { ProjectId } from "@t3tools/contracts/baseSchemas";
import {
  PROJECT_SPACE_MAX_TASKS,
  PROJECT_SPACE_TITLE_MAX_CHARS,
  ProjectSpaceStorageError,
  type ProjectTaskIndex,
  type ProjectTaskIndexInput,
} from "@t3tools/contracts/projectSpace";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import * as Effect from "effect/Effect";
import type * as SqlClient from "effect/sql/SqlClient";

import type { ProjectSpaces } from "./ProjectSpaces.ts";

type Entry = ProjectTaskIndex[number];

/** Return the newest assignment per local worker, including workers started from chat.
 * Never use a prompt as a fallback title. The scoped conversation holds the full record. */
const workersFor = (sql: SqlClient.SqlClient, projectId: ProjectId) =>
  sql<Entry["workers"][number]>`
    WITH assignments AS (
      SELECT child.thread_id AS "threadId",
        substr(COALESCE(json_extract(child.payload_json, '$.title'), ''), 1, ${PROJECT_SPACE_TITLE_MAX_CHARS}) AS title,
        s.status, s.updated_at AS "updatedAt",
        row_number() OVER (PARTITION BY child.thread_id
          ORDER BY COALESCE(s.started_at, s.updated_at) DESC, s.updated_at DESC, s.subagent_id DESC) AS position
      FROM orchestration_v2_projection_threads AS child
      JOIN orchestration_v2_projection_subagents AS s
        ON s.child_thread_id = child.thread_id AND s.origin = 'app_owned'
        AND s.thread_id = json_extract(child.payload_json, '$.lineage.parentThreadId')
      JOIN orchestration_v2_projection_threads AS parent
        ON parent.thread_id = s.thread_id AND parent.project_id = child.project_id AND parent.deleted_at IS NULL
      WHERE child.project_id = ${projectId} AND child.deleted_at IS NULL AND child.archived_at IS NULL
        AND json_extract(child.payload_json, '$.lineage.relationshipToParent') = 'subagent'
    )
    SELECT "threadId", title, status, "updatedAt" FROM assignments
    WHERE position = 1
    ORDER BY status IN ('completed','cancelled'), "updatedAt" DESC, "threadId"
    LIMIT ${PROJECT_SPACE_MAX_TASKS + 1}
  `.pipe(NodeSqliteClient.readOnly);

export function makeProjectTaskIndex(
  sql: SqlClient.SqlClient,
  get: ProjectSpaces["Service"]["get"],
): ProjectSpaces["Service"]["taskIndex"] {
  return Effect.fn("ProjectSpaces.taskIndex")(function* ({ projectIds }: ProjectTaskIndexInput) {
    const pages = yield* Effect.forEach(projectIds, (projectId) =>
      Effect.gen(function* () {
        const storageError = (cause: unknown) =>
          new ProjectSpaceStorageError({ projectId, operation: "read", cause });
        const [project] = yield* sql<{ configured: number }>`
        SELECT EXISTS(SELECT 1 FROM yamare_project_spaces WHERE project_id = ${projectId}) AS configured
        FROM projection_projects WHERE project_id = ${projectId} AND deleted_at IS NULL AND archived_at IS NULL
      `.pipe(NodeSqliteClient.readOnly, Effect.mapError(storageError));
        if (!project) return [];
        const workers = yield* workersFor(sql, projectId).pipe(Effect.mapError(storageError));
        // Reuse the same receipt checks and approval states as the project editor.
        const ownerTasks = project.configured ? (yield* get(projectId)).tasks : [];
        const tasks = ownerTasks.map(({ id, title, status, updatedAt, dispatch, threadId }) => ({
          id,
          title,
          status,
          updatedAt,
          ...(dispatch?.kind === "assistant" && threadId ? { botThreadId: threadId } : {}),
        }));
        return [
          {
            projectId,
            tasks,
            workers: workers.slice(0, PROJECT_SPACE_MAX_TASKS),
            moreWorkers: workers.length > PROJECT_SPACE_MAX_TASKS,
          } satisfies Entry,
        ];
      }),
    );
    return pages.flat();
  });
}
