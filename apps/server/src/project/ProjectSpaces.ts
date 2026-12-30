import type {
  ProjectId,
  ProviderThreadId,
  RunAttemptId,
  RunId,
  ThreadId,
} from "@t3tools/contracts/baseSchemas";
import {
  PROJECT_SPACE_TASK_DESCRIPTION_MAX_CHARS as evidenceLimit,
  projectBatchRequestId,
  ProjectSpaceConflictError,
  ProjectSpaceContent,
  ProjectSpaceGetError,
  ProjectSpaceInvalidThreadError,
  ProjectSpaceNotFoundError,
  ProjectSpaceSaveError,
  ProjectSpaceStorageError,
  type ProjectSpace,
  type ProjectSpaceSaveInput,
  type ProjectSpaceTask,
  type ProjectTaskIndex,
  type ProjectTaskIndexInput,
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

import { delegationSuffix } from "./projectDelegation.ts";
import { makeProjectTaskIndex } from "./projectTaskIndex.ts";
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
    readonly taskIndex: (
      input: ProjectTaskIndexInput,
    ) => Effect.Effect<ProjectTaskIndex, ProjectSpaceGetError>;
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
const encodeDelegations = Schema.encodeEffect(
  Schema.fromJsonString(
    Schema.Array(
      Schema.Struct({
        task: Schema.String,
        message: Schema.String,
        sender: Schema.String,
        suffix: Schema.NullOr(Schema.String),
      }),
    ),
  ),
);
const encodeDirectSends = Schema.encodeEffect(
  Schema.fromJsonString(
    Schema.Array(
      Schema.Struct({
        message: Schema.String,
        sender: Schema.String,
        target: Schema.String,
        suffix: Schema.String,
      }),
    ),
  ),
);
const decodeContent = Schema.decodeUnknownEffect(ContentJson);
const isGetError = Schema.is(ProjectSpaceGetError);
const isSaveError = Schema.is(ProjectSpaceSaveError);

interface DispatchReceipt extends WorkerReceipt {
  readonly messageId: string;
  readonly coordinator: string;
  readonly coordinatorFinished?: number;
  readonly instanceId?: string | null;
  readonly selectedModel?: string | null;
  readonly isolation?: string | null;
  readonly worker: ThreadId | null;
  readonly parent: string | null;
}

interface WorkerReceipt {
  readonly status: string | null;
  readonly result: string | null;
  readonly omitted: number | null;
  readonly model: string | null;
  readonly finishedAt: string | null;
}

/** Rebuild a checkpoint from the saved request after a restart. Only the owner accepts work. */
function resolveDispatch(
  task: ProjectSpaceTask,
  row: DispatchReceipt | undefined,
): ProjectSpaceTask {
  const { dispatch } = task;
  if (!dispatch) return task;
  const delivered = row?.coordinator === dispatch.coordinatorThreadId;
  const review = dispatch.kind === "review";
  const active = review ? "In Review" : "In Progress";
  // A save elsewhere may have persisted the derived warning. Resume tracking if a
  // later coordinator turn launches the exact request. Preserve explicit owner decisions.
  const tracking =
    task.status === active ||
    (task.status === "Needs You" && dispatch.attention === "missing-worker");
  const receipt = { ...dispatch, delivered, assignedThreadId: undefined, attention: undefined };
  const resolved: ProjectSpaceTask = {
    ...task,
    dispatch: receipt,
  };
  if (!delivered || !row?.worker) {
    // A coordinator can finish without starting every requested worker. No retry is implicit.
    return delivered && row?.coordinatorFinished && tracking
      ? { ...resolved, status: "Needs You", dispatch: { ...receipt, attention: "missing-worker" } }
      : resolved;
  }
  if (dispatch.kind === "followup" || dispatch.kind === "assistant") {
    if (dispatch.targetThreadId && dispatch.targetThreadId !== row.worker) return resolved;
    if (task.threadId !== row.worker && task.reviewThreadId !== row.worker) return resolved;
  } else {
    if (row.parent !== row.coordinator) return resolved;
    if (review) {
      if (row.worker === task.threadId) return resolved;
    } else if (task.threadId && task.threadId !== row.worker) return resolved;
  }
  const requested = dispatch.requested;
  const mismatch =
    requested &&
    (requested.instanceId !== row.instanceId ||
      requested.model !== row.selectedModel ||
      (row.status === "completed" && requested.isolation !== row.isolation));
  const linked: ProjectSpaceTask = {
    ...task,
    status: tracking ? active : task.status,
    dispatch: {
      ...receipt,
      assignedThreadId: row.worker,
      attention: mismatch ? "different-target" : undefined,
    },
    ...(dispatch.kind === "delegate" || dispatch.kind === "batch" ? { threadId: row.worker } : {}),
    ...(review && !task.reviewThreadId && !task.review ? { reviewThreadId: row.worker } : {}),
  };
  if (!tracking) return linked;
  const outcome = recordOutcome(
    linked,
    row,
    dispatch.requestedAt,
    review || row.worker === linked.reviewThreadId ? row.worker : null,
  );
  return mismatch && outcome.status === "To Verify" ? { ...outcome, status: "Needs You" } : outcome;
}

function recordOutcome(
  linked: ProjectSpaceTask,
  row: WorkerReceipt,
  requestedAt: string,
  reviewer: ThreadId | null,
): ProjectSpaceTask {
  if (
    row.status === "failed" ||
    row.status === "cancelled" ||
    row.status === "interrupted" ||
    row.status === "rolled_back"
  )
    return { ...linked, status: "Needs You" };
  if (row.status !== "completed") return linked;
  const result = row.result;
  if (!result?.trim()) return { ...linked, status: "Needs You" };
  const evidence = {
    text: result.slice(0, evidenceLimit),
    recordedAt: row.finishedAt ?? requestedAt,
    partial: !!row.omitted || result.length > evidenceLimit,
    ...(row.model ? { model: row.model.slice(0, 200) } : {}),
  };
  return {
    ...linked,
    status: "To Verify",
    ...(reviewer ? { reviewThreadId: reviewer, review: evidence } : { evidence }),
  };
}

const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const crypto = yield* Digest.Digest;

  const requireProject = Effect.fnUntraced(function* (projectId: ProjectId) {
    const rows = yield* sql`
      SELECT 1 FROM projection_projects WHERE project_id = ${projectId} AND deleted_at IS NULL
    `;
    if (rows.length === 0) return yield* new ProjectSpaceNotFoundError({ projectId });
  });

  const read = Effect.fnUntraced(function* (projectId: ProjectId, contextOnly = false) {
    const [row] = yield* sql<{
      readonly revision: number;
      readonly updatedAt: string;
      readonly content: string;
    }>`
      -- Omit task text and evidence at the storage boundary on the provider path.
      SELECT revision, updated_at AS "updatedAt",
        CASE WHEN ${contextOnly ? 1 : 0} THEN json_set(json_remove(content_json,'$.workerPresets'), '$.tasks', json('[]'))
        ELSE content_json END AS "content"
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
      [
        coordinatorThreadId,
        ...assistants,
        ...tasks,
        ...tasks.flatMap((task) => [
          task.reviewThreadId ?? null,
          task.dispatch?.coordinatorThreadId ?? null,
        ]),
      ].flatMap((entry) => {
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

  // A message sent to an existing worker is filed under its original parent even when
  // a replacement coordinator sends it. A named bot has no parent at all. In both
  // cases bind the exact MCP request key, sender, project and destination to one run.
  const directReceipts = Effect.fnUntraced(function* (
    projectId: ProjectId,
    tasks: readonly ProjectSpaceTask[],
  ) {
    const sends = tasks.flatMap(({ dispatch, threadId, reviewThreadId }) => {
      const target = dispatch?.targetThreadId;
      if (
        !target ||
        !dispatch ||
        (dispatch.kind !== "followup" && dispatch.kind !== "assistant") ||
        (target !== threadId && target !== reviewThreadId)
      )
        return [];
      return [
        {
          message: dispatch.messageId,
          sender: dispatch.coordinatorThreadId,
          target,
          // Corresponds to stableOperationMessageId in OrchestratorMcpService.
          suffix: `:thread-send:${encodeURIComponent(dispatch.messageId.toWellFormed())}`,
        },
      ];
    });
    if (!sends.length) return [];
    const encoded = yield* encodeDirectSends(sends);
    return yield* sql<DispatchReceipt>`
      WITH requests AS MATERIALIZED (
        SELECT json_extract(value, '$.message') AS message,
          json_extract(value, '$.sender') AS sender, json_extract(value, '$.target') AS target,
          json_extract(value, '$.suffix') AS suffix
        FROM json_each(${encoded})
      ), deliveries AS MATERIALIZED (
        -- Index the stable request keys once per destination, even when many
        -- assignments reuse one bot. Check the sender and run on matching rows.
        SELECT sent.thread_id AS target, sent.message_id,
          substr(sent.message_id, instr(sent.message_id, ':thread-send:')) AS suffix
        FROM (SELECT DISTINCT target FROM requests) AS destinations
        CROSS JOIN orchestration_v2_projection_threads AS destination
          ON destination.thread_id = destinations.target AND destination.project_id = ${projectId}
          AND destination.deleted_at IS NULL
        CROSS JOIN orchestration_v2_projection_messages AS sent
          ON sent.thread_id = destination.thread_id AND sent.role = 'user'
        WHERE sent.message_id GLOB 'message:mcp:*:thread-send:*'
      ), matches AS (
        SELECT request.message AS "messageId", origin.thread_id AS "coordinator",
          MAX(senderRun.status IN ('completed','interrupted','failed','cancelled','rolled_back')) AS "coordinatorFinished",
          CASE WHEN COUNT(run.run_id) = 1 THEN MAX(run.thread_id) END AS "worker",
          MAX(run.run_id) AS "runId", MAX(run.status) AS "status",
          MAX(run.completed_at) AS "finishedAt", MAX(run.payload_json) AS "runPayload",
          MAX(json_extract(recipient.payload_json, '$.lineage.parentThreadId')) AS parent
        -- Start with the small selection, then look up its exact sender and recipient.
        -- An unordered join can enumerate every user message in the project for every send.
        FROM requests AS request
        CROSS JOIN orchestration_v2_projection_messages AS origin
          ON origin.message_id = request.message AND origin.thread_id = request.sender
          AND origin.role = 'user'
        LEFT JOIN orchestration_v2_projection_runs AS senderRun
          ON senderRun.run_id = origin.run_id AND senderRun.thread_id = origin.thread_id
        CROSS JOIN orchestration_v2_projection_threads AS sender
          ON sender.thread_id = origin.thread_id AND sender.project_id = ${projectId}
          AND sender.deleted_at IS NULL
        CROSS JOIN orchestration_v2_projection_threads AS recipient
          ON recipient.thread_id = request.target AND recipient.project_id = sender.project_id
          AND recipient.thread_id <> sender.thread_id AND recipient.deleted_at IS NULL
        LEFT JOIN deliveries AS candidate
          ON candidate.target = recipient.thread_id AND candidate.suffix = request.suffix
        LEFT JOIN orchestration_v2_projection_messages AS sent
          ON sent.message_id = candidate.message_id AND sent.thread_id = recipient.thread_id
          AND json_extract(sent.payload_json, '$.senderThreadId') = origin.thread_id
          AND json_extract(sent.payload_json, '$.createdBy') = 'agent'
          AND json_extract(sent.payload_json, '$.creationSource') = 'mcp'
        LEFT JOIN orchestration_v2_projection_runs AS run
          ON run.run_id = sent.run_id AND run.thread_id = recipient.thread_id
          AND json_extract(run.payload_json, '$.userMessageId') = sent.message_id
        GROUP BY request.message
      )
      SELECT matched."messageId", matched.coordinator, matched."coordinatorFinished", matched.worker, matched.parent,
        COALESCE(s.status, matched.status) AS "status",
        COALESCE(s.completed_at, matched."finishedAt") AS "finishedAt",
        substr(COALESCE(json_extract(s.payload_json, '$.result'), (
          SELECT json_extract(reply.payload_json, '$.text')
          FROM orchestration_v2_projection_messages AS reply
          WHERE reply.run_id = matched."runId" AND reply.thread_id = matched.worker
            AND reply.role = 'assistant' AND reply.streaming = 0
          ORDER BY reply.created_at DESC, reply.updated_at DESC, reply.message_id DESC LIMIT 1
        )), 1, ${evidenceLimit + 1}) AS "result",
        json_extract(s.payload_json, '$.resultOmitted') AS "omitted",
        substr(COALESCE(json_extract(s.payload_json, '$.executedModel'),
          json_extract(matched."runPayload", '$.executedModel'),
          json_extract(matched."runPayload", '$.modelSelection.model')), 1, 200) AS "model"
      FROM matches AS matched
      LEFT JOIN orchestration_v2_projection_subagents AS s
        ON s.subagent_id = json_extract(matched."runPayload", '$.delegatedTaskId')
        AND s.thread_id = matched.parent AND s.child_thread_id = matched.worker
        AND s.origin = 'app_owned'
    `;
  });

  // Recover a send from the persisted turn, including when the UI never received its response.
  // Never infer identity from task titles, elapsed time, the newest run or a different project.
  // One chat turn can launch many workers with the same title. A capture names
  // a particular application-owned node and child, even after a later follow-up.
  const captureWorkers = Effect.fnUntraced(function* (
    projectId: ProjectId,
    tasks: readonly ProjectSpaceTask[],
  ) {
    const ids = tasks.flatMap(({ capture }) => (capture ? [capture.subagentId] : []));
    if (!ids.length) return { tasks, invalid: null };
    const rows = yield* sql<WorkerReceipt & { id: string; parent: ThreadId; worker: ThreadId }>`
      SELECT s.subagent_id AS "id", s.thread_id AS "parent", child.thread_id AS "worker",
        s.status, COALESCE(s.completed_at, s.updated_at) AS "finishedAt",
        CASE WHEN json_type(s.payload_json, '$.result') = 'text'
          THEN substr(json_extract(s.payload_json, '$.result'), 1, ${evidenceLimit + 1}) END AS "result",
        json_extract(s.payload_json, '$.resultOmitted') AS "omitted",
        substr(COALESCE(json_extract(s.payload_json, '$.executedModel'),
          json_extract(s.payload_json, '$.model')), 1, 200) AS "model"
      FROM orchestration_v2_projection_subagents AS s
      JOIN orchestration_v2_projection_threads AS parent
        ON parent.thread_id = s.thread_id AND parent.project_id = ${projectId}
        AND parent.deleted_at IS NULL
      JOIN orchestration_v2_projection_threads AS child
        ON child.thread_id = s.child_thread_id AND child.project_id = parent.project_id
        AND child.deleted_at IS NULL
        AND json_extract(child.payload_json, '$.lineage.relationshipToParent') = 'subagent'
        AND json_extract(child.payload_json, '$.lineage.parentThreadId') = parent.thread_id
      WHERE s.origin = 'app_owned' AND ${sql.in("s.subagent_id", ids)}
    `;
    const matches = new Map(
      rows.map((row) => [JSON.stringify([row.parent, row.id, row.worker]), row]),
    );
    let invalid: ThreadId | null = null;
    const captured = tasks.map((task): ProjectSpaceTask => {
      if (!task.capture) return task;
      const { capture, ...saved } = task;
      const row = matches.get(
        JSON.stringify([capture.parentThreadId, capture.subagentId, task.threadId]),
      );
      if (!row || task.dispatch) {
        invalid = capture.parentThreadId;
        return task.status === "In Progress" ? { ...saved, status: "Needs You" } : saved;
      }
      if (task.status !== "In Progress" && task.status !== "To Verify") return saved;
      const updated = recordOutcome(saved, row, task.createdAt, null);
      return updated === saved ? task : updated;
    });
    return { tasks: captured, invalid };
  });

  const reconcileDispatches = Effect.fnUntraced(function* (
    projectId: ProjectId,
    tasks: readonly ProjectSpaceTask[],
  ) {
    if (!tasks.some((task) => task.dispatch)) return tasks;
    const requests = tasks.flatMap(({ id, dispatch }) => {
      if (!dispatch || dispatch.targetThreadId || dispatch.kind === "assistant") return [];
      const key =
        dispatch.batchIndex !== undefined
          ? projectBatchRequestId(dispatch.messageId, dispatch.batchIndex)
          : dispatch.requested
            ? dispatch.messageId
            : null;
      const suffix = key === null ? null : delegationSuffix(key);
      return [
        { task: id, message: dispatch.messageId, sender: dispatch.coordinatorThreadId, suffix },
      ];
    });
    const direct = yield* directReceipts(projectId, tasks);
    const rows = !requests.length
      ? []
      : yield* sql<DispatchReceipt & { task: string }>`
      WITH requests AS MATERIALIZED (
        SELECT json_extract(value, '$.task') AS task, json_extract(value, '$.message') AS message,
          json_extract(value, '$.sender') AS sender, json_extract(value, '$.suffix') AS suffix
        FROM json_each(${yield* encodeDelegations(requests)})
      ), workers AS MATERIALIZED (
        -- Materialize just the identifiers once per coordinator so SQLite can
        -- index both keyed sends and older sends that match only by run.
        -- The namespace and key are encoded separately by stableCommandId.
        SELECT s.subagent_id AS id, s.thread_id AS sender, s.run_id AS runId,
          CASE WHEN s.subagent_id GLOB 'node:delegated-task:command%3Amcp%3A*'
            THEN substr(s.subagent_id, instr(s.subagent_id, ${delegationSuffix("")})) END AS suffix
        FROM (SELECT DISTINCT sender FROM requests) AS coordinators
        CROSS JOIN orchestration_v2_projection_threads AS coordinator
          ON coordinator.thread_id = coordinators.sender AND coordinator.project_id = ${projectId}
          AND coordinator.deleted_at IS NULL
        CROSS JOIN orchestration_v2_projection_subagents AS s
          ON s.thread_id = coordinator.thread_id AND s.origin = 'app_owned'
      )
      SELECT request.task, m.message_id AS "messageId", m.thread_id AS "coordinator",
        MAX(run.status IN ('completed','interrupted','failed','cancelled','rolled_back')) AS "coordinatorFinished",
        CASE WHEN COUNT(s.subagent_id) = 1 THEN MAX(child.thread_id) END AS "worker",
        MAX(json_extract(child.payload_json, '$.lineage.parentThreadId')) AS "parent",
        MAX(COALESCE(json_extract(s.payload_json, '$.modelSelection.instanceId'), s.provider_instance_id, s.provider)) AS "instanceId",
        MAX(COALESCE(json_extract(s.payload_json, '$.modelSelection.model'), json_extract(s.payload_json, '$.model'))) AS "selectedModel",
        MAX(CASE WHEN json_extract(child.payload_json, '$.worktreePath') IS json_extract(parent.payload_json, '$.worktreePath')
          THEN 'shared' WHEN json_extract(child.payload_json, '$.worktreePath') IS NOT NULL THEN 'worktree' END) AS "isolation",
        CASE WHEN COUNT(s.subagent_id) = 1 THEN MAX(s.status) END AS "status",
        MAX(COALESCE(s.completed_at, s.updated_at)) AS "finishedAt",
        MAX(CASE WHEN json_type(s.payload_json, '$.result') = 'text'
          THEN substr(json_extract(s.payload_json, '$.result'), 1, ${evidenceLimit + 1}) END) AS "result",
        MAX(json_extract(s.payload_json, '$.resultOmitted')) AS "omitted",
        MAX(substr(COALESCE(json_extract(s.payload_json, '$.executedModel'),
          json_extract(s.payload_json, '$.model')), 1, 200)) AS "model"
      FROM requests AS request
      JOIN orchestration_v2_projection_messages AS m
        ON m.message_id = request.message AND m.thread_id = request.sender AND m.role = 'user'
      LEFT JOIN orchestration_v2_projection_runs AS run
        ON run.run_id = m.run_id AND run.thread_id = m.thread_id
      JOIN orchestration_v2_projection_threads AS parent
        ON parent.thread_id = m.thread_id AND parent.project_id = ${projectId}
        AND parent.deleted_at IS NULL
      LEFT JOIN workers AS keyed
        ON keyed.sender = m.thread_id AND keyed.suffix = request.suffix
      LEFT JOIN workers AS legacy
        ON request.suffix IS NULL AND legacy.sender = m.thread_id AND legacy.runId = m.run_id
      LEFT JOIN orchestration_v2_projection_subagents AS s
        ON s.subagent_id = COALESCE(keyed.id, legacy.id) AND s.thread_id = m.thread_id
        AND (s.run_id = m.run_id OR EXISTS (
          SELECT 1 FROM orchestration_v2_projection_runs AS retry
          WHERE retry.run_id = s.run_id AND retry.thread_id = m.thread_id AND retry.ordinal > run.ordinal
        ))
      LEFT JOIN orchestration_v2_projection_threads AS child
        ON child.thread_id = s.child_thread_id AND child.project_id = parent.project_id
        AND child.deleted_at IS NULL
        AND json_extract(child.payload_json, '$.lineage.relationshipToParent') = 'subagent'
      GROUP BY request.task, m.message_id, m.thread_id
    `;
    const receipts = new Map(rows.map((row) => [row.task, row]));
    const sends = new Map(direct.map((row) => [row.messageId, row]));
    return tasks.map((task) => {
      if (!task.dispatch) return task;
      const matched =
        task.dispatch.targetThreadId || task.dispatch.kind === "assistant"
          ? sends.get(task.dispatch.messageId)
          : receipts.get(task.id);
      return resolveDispatch(task, matched);
    });
  });

  const get: ProjectSpaces["Service"]["get"] = Effect.fn("ProjectSpaces.get")(
    function* (projectId) {
      yield* requireProject(projectId);
      const { content, revision, updatedAt } = yield* read(projectId);
      const captured = yield* captureWorkers(projectId, content.tasks);
      const tasks = yield* reconcileDispatches(projectId, captured.tasks);
      const threads = yield* namedThreads(projectId, { ...content, tasks });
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
        ...(coordinatorThreadId !== null && threads.get(coordinatorThreadId)?.archived
          ? { archivedCoordinatorThreadId: coordinatorThreadId }
          : {}),
        assistants: content.assistants.filter(({ threadId }) => threads.has(threadId)),
        tasks: tasks.map(({ threadId, reviewThreadId, dispatch, ...task }) => ({
          ...task,
          threadId: threadId !== null && threads.has(threadId) ? threadId : null,
          ...(reviewThreadId && threads.has(reviewThreadId) ? { reviewThreadId } : {}),
          ...(dispatch &&
          threads.has(dispatch.coordinatorThreadId) &&
          (!dispatch.targetThreadId || threads.has(dispatch.targetThreadId))
            ? { dispatch }
            : {}),
        })),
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
    for (const { threadId, reviewThreadId, dispatch } of content.tasks) {
      for (const id of [threadId, reviewThreadId, dispatch?.coordinatorThreadId]) {
        if (id && !threads.has(id)) return yield* reject(id, "not-in-project");
      }
      if (
        dispatch?.targetThreadId &&
        (dispatch.targetThreadId === dispatch.coordinatorThreadId ||
          (dispatch.targetThreadId !== threadId && dispatch.targetThreadId !== reviewThreadId))
      ) {
        return yield* reject(dispatch.targetThreadId, "not-in-project");
      }
      if (
        reviewThreadId &&
        (reviewThreadId === threadId || !threads.get(reviewThreadId)?.isChild)
      ) {
        return yield* reject(reviewThreadId, "invalid-reviewer");
      }
    }
  });

  const save: ProjectSpaces["Service"]["save"] = Effect.fn("ProjectSpaces.save")(
    function* ({ projectId, expectedRevision, clearArchivedCoordinator, ...content }) {
      const updatedAt = DateTime.formatIso(yield* DateTime.now);
      const revision = expectedRevision + 1;
      const saved = yield* sql.withTransaction(
        Effect.gen(function* () {
          yield* requireProject(projectId);
          const stored = yield* read(projectId);
          const currentRevision = stored.revision;
          if (currentRevision !== expectedRevision) {
            return yield* new ProjectSpaceConflictError({
              projectId,
              expectedRevision,
              currentRevision,
            });
          }
          yield* requireValidThreads(projectId, content);
          // The picker hides archived conversations. Editing unrelated fields must not turn
          // that omission into a permanent change of role.
          let coordinatorThreadId = content.coordinatorThreadId;
          const previous = stored.content.coordinatorThreadId;
          if (!coordinatorThreadId && previous && !clearArchivedCoordinator) {
            const threads = yield* namedThreads(projectId, {
              ...EMPTY,
              coordinatorThreadId: previous,
            });
            if (threads.get(previous)?.archived) coordinatorThreadId = previous;
          }
          const captured = yield* captureWorkers(projectId, content.tasks);
          if (captured.invalid)
            return yield* new ProjectSpaceInvalidThreadError({
              projectId,
              threadId: captured.invalid,
              reason: "invalid-worker",
            });
          // Older clients can omit these fields. Clear them with an empty string or array.
          const presets = content.workerPresets ?? stored.content.workerPresets;
          const role = content.coordinatorInstructions ?? stored.content.coordinatorInstructions;
          const values = {
            tasks: captured.tasks,
            ...(presets === undefined ? {} : { workerPresets: presets }),
            ...(role === undefined ? {} : { coordinatorInstructions: role }),
          };
          const encoded = yield* encodeContent({
            ...content,
            coordinatorThreadId,
            ...values,
          });
          yield* sql`
            INSERT INTO yamare_project_spaces (project_id, revision, updated_at, content_json)
            VALUES (${projectId}, ${revision}, ${updatedAt}, ${encoded})
            ON CONFLICT (project_id) DO UPDATE SET
              revision = excluded.revision,
              updated_at = excluded.updated_at,
              content_json = excluded.content_json
          `;
          return values;
        }),
      );
      return { projectId, revision, updatedAt, ...content, ...saved };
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
      const { content } = yield* read(projectId, true).pipe(NodeSqliteClient.readOnly);
      let visible = content;
      if (threadId === content.coordinatorThreadId && content.assistants.length) {
        const roster = yield* namedThreads(projectId, {
          ...EMPTY,
          assistants: content.assistants,
        }).pipe(NodeSqliteClient.readOnly);
        visible = {
          ...content,
          assistants: content.assistants.filter(
            (bot) => roster.get(bot.threadId)?.archived === false,
          ),
        };
      }
      const text = renderProjectContext(visible, threadId, quote);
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

  return ProjectSpaces.of({
    get,
    taskIndex: makeProjectTaskIndex(sql, get),
    save,
    turnContext,
    undelivered,
    recordDelivery,
  });
});

export const layer = Layer.effect(ProjectSpaces, make);
