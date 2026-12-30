import type { RunId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import type { ProviderInteractionMode, RuntimeMode } from "@t3tools/contracts/providerPolicy";
import { projectBatchRequestId } from "@t3tools/contracts/projectSpace";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import * as Effect from "effect/Effect";
import type * as SqlClient from "effect/sql/SqlClient";

/** stableCommandId encodes the request key, then the delegated node id encodes the command. */
export function delegationSuffix(key: string) {
  return encodeURIComponent(`:delegate-task:${encodeURIComponent(key.toWellFormed())}`);
}

interface Launch {
  readonly threadId: ThreadId;
  readonly runId: RunId | null;
  readonly key: string | undefined;
  /** A remote target can never satisfy a project-local assignment. */
  readonly model: ModelSelection | null;
  readonly isolation: "worktree" | "shared";
  readonly runtimeMode?: RuntimeMode;
  readonly interactionMode?: ProviderInteractionMode;
}

interface Assignment {
  readonly message: string;
  readonly batchIndex: number | null;
  readonly instance: string;
  readonly model: string;
  readonly isolation: string;
  readonly runtimeMode: string | null;
  readonly interactionMode: string | null;
  readonly current: number;
}

/**
 * Check a tracked assignment before creating a worktree or contacting a worker.
 * Scope by the originating user turn as well as the request key so dropping the key
 * cannot silently turn a tracked batch into an ordinary, untracked delegation.
 */
export const projectDelegationWarning = Effect.fn("projectDelegationWarning")(function* (
  sql: SqlClient.SqlClient,
  launch: Launch,
) {
  const assignments = yield* sql<Assignment>`
    SELECT m.message_id AS message,
      json_extract(t.value, '$.dispatch.batchIndex') AS "batchIndex",
      json_extract(t.value, '$.dispatch.requested.instanceId') AS instance,
      json_extract(t.value, '$.dispatch.requested.model') AS model,
      json_extract(t.value, '$.dispatch.requested.isolation') AS isolation,
      json_extract(t.value, '$.dispatch.requested.runtimeMode') AS "runtimeMode",
      json_extract(t.value, '$.dispatch.requested.interactionMode') AS "interactionMode",
      CASE WHEN ${launch.runId} IS NOT NULL THEN m.run_id = ${launch.runId}
        ELSE r.status IN ('preparing','starting','running','waiting') END AS "current"
    FROM orchestration_v2_projection_threads AS parent
    JOIN yamare_project_spaces AS space ON space.project_id = parent.project_id
    CROSS JOIN json_each(space.content_json, '$.tasks') AS t
    CROSS JOIN orchestration_v2_projection_messages AS m
    LEFT JOIN orchestration_v2_projection_runs AS r ON r.run_id = m.run_id AND r.thread_id = m.thread_id
    WHERE parent.thread_id = ${launch.threadId} AND parent.deleted_at IS NULL
      AND json_extract(t.value, '$.dispatch.coordinatorThreadId') = parent.thread_id
      AND json_type(t.value, '$.dispatch.requested') = 'object'
      AND m.message_id = json_extract(t.value, '$.dispatch.messageId')
      AND m.thread_id = parent.thread_id AND m.role = 'user'
  `.pipe(NodeSqliteClient.readOnly);
  if (!assignments.length) return null;
  const current = assignments.filter((a) => a.current);
  const matches = (current.length ? current : assignments).filter(
    (a) =>
      (a.batchIndex === null ? a.message : projectBatchRequestId(a.message, a.batchIndex)) ===
      launch.key,
  );
  if (!matches.length && !current.length) return null;
  const [expected] = matches;
  if (!expected || matches.length !== 1 || !launch.key)
    return "Use the exact clientRequestId for each tracked project assignment. Ask the owner if an assignment is unclear.";
  if (
    !launch.model ||
    expected.instance !== launch.model.instanceId ||
    expected.model !== launch.model.model ||
    expected.isolation !== launch.isolation
  )
    return "The worker must use the exact local provider, model and isolation selected in the project assignment. Report any unavailable choice to the owner.";
  if (
    (expected.runtimeMode !== null && expected.runtimeMode !== launch.runtimeMode) ||
    (expected.interactionMode !== null && expected.interactionMode !== launch.interactionMode)
  ) {
    return "The worker must use the permissions and interaction mode selected in this assignment. Keep the requested modes or report the blocker to the owner.";
  }
  // The runtime handles retries of the same command. A new MCP session creates a
  // different command ID, so a retry there needs a separate duplicate check.
  const suffix = delegationSuffix(launch.key);
  const started = yield* sql`
    SELECT 1 FROM orchestration_v2_projection_subagents
    WHERE thread_id = ${launch.threadId} AND origin = 'app_owned'
      AND subagent_id GLOB 'node:delegated-task:command%3Amcp%3A*'
      AND substr(subagent_id, -length(${suffix})) = ${suffix}
    LIMIT 1
  `.pipe(NodeSqliteClient.readOnly);
  return started.length
    ? "This assignment already has a worker. Check that worker before requesting any more work."
    : null;
});
