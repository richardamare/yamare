import * as Schema from "effect/Schema";

import { ProviderInstanceId } from "./providerInstance.ts";
import { OrchestrationV2TurnItemStatus } from "./orchestrationV2.ts";
import { RuntimeMode } from "./providerPolicy.ts";

import {
  IsoDateTime,
  MessageId,
  NodeId,
  NonNegativeInt,
  ProjectId,
  ThreadId,
  TrimmedNonEmptyString,
} from "./baseSchemas.ts";

// Every turn that needs the project context gets all of it, so these bounds also cap the prompt.
export const PROJECT_SPACE_INSTRUCTIONS_MAX_CHARS = 16_000;
export const PROJECT_SPACE_ASSISTANT_INSTRUCTIONS_MAX_CHARS = 4_000;
/** Titles and text of every knowledge document together. */
export const PROJECT_SPACE_KNOWLEDGE_MAX_TOTAL_CHARS = 40_000;
export const PROJECT_SPACE_KNOWLEDGE_MAX_DOCUMENTS = 50;
export const PROJECT_SPACE_MAX_ASSISTANTS = 20;
export const PROJECT_SPACE_MAX_WORKER_PRESETS = 30;
export const PROJECT_SPACE_MAX_TASKS = 500;
export const PROJECT_SPACE_TITLE_MAX_CHARS = 200;
export const PROJECT_SPACE_TASK_DESCRIPTION_MAX_CHARS = 4_000;

const ItemId = TrimmedNonEmptyString.check(Schema.isMaxLength(100));
const Title = TrimmedNonEmptyString.check(Schema.isMaxLength(PROJECT_SPACE_TITLE_MAX_CHARS));
const Timestamp = IsoDateTime.check(
  Schema.isPattern(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/),
  Schema.makeFilter((value) => !Number.isNaN(Date.parse(value)) || "Expected a real date and time"),
);

const hasUnique = <A>(key: (item: A) => string, label: string) =>
  Schema.makeFilter(
    (items: ReadonlyArray<A>) =>
      new Set(items.map(key)).size === items.length || `Expected every ${label} to be unique`,
  );

export const ProjectSpaceKnowledge = Schema.Struct({
  id: ItemId,
  title: Title,
  text: Schema.String.check(Schema.isMaxLength(PROJECT_SPACE_KNOWLEDGE_MAX_TOTAL_CHARS)),
});
export type ProjectSpaceKnowledge = typeof ProjectSpaceKnowledge.Type;

export const ProjectSpaceAssistant = Schema.Struct({
  threadId: ThreadId,
  name: TrimmedNonEmptyString.check(Schema.isMaxLength(100)),
  instructions: Schema.String.check(
    Schema.isMaxLength(PROJECT_SPACE_ASSISTANT_INSTRUCTIONS_MAX_CHARS),
  ),
  color: Schema.String.check(Schema.isMaxLength(32)),
});
export type ProjectSpaceAssistant = typeof ProjectSpaceAssistant.Type;

export const ProjectSpaceTaskStatus = Schema.Literals([
  "Idea",
  "To Do",
  "In Progress",
  "Needs You",
  "To Verify",
  "In Review",
  "Done",
  "Cancelled",
]);
export type ProjectSpaceTaskStatus = typeof ProjectSpaceTaskStatus.Type;

/** Evidence never overwrites an owner's notes. The original conversation holds the full output. */
export const ProjectTaskEvidence = Schema.Struct({
  text: Schema.String.check(Schema.isMaxLength(PROJECT_SPACE_TASK_DESCRIPTION_MAX_CHARS)),
  recordedAt: Timestamp,
  partial: Schema.Boolean,
  model: Schema.optional(Schema.String.check(Schema.isMaxLength(200))),
});
export type ProjectTaskEvidence = typeof ProjectTaskEvidence.Type;

/** A stable, per-assignment MCP key. Never reuse a task title as an identifier. */
export function projectBatchRequestId(messageId: string, index: number) {
  return `${messageId}-w${index}`;
}

// Omitted fields keep the native delegation defaults. A worker can always request a
// narrower mode, never one more permissive than the coordinator.
const workerModes = {
  runtimeMode: Schema.optional(RuntimeMode),
  interactionMode: Schema.optional(Schema.Literal("plan")),
};
export const ProjectTaskTarget = Schema.Struct({
  ...workerModes,
  instanceId: TrimmedNonEmptyString,
  model: TrimmedNonEmptyString,
  isolation: Schema.Literals(["shared", "worktree"]),
});
export type ProjectTaskTarget = typeof ProjectTaskTarget.Type;
export type WorkerModes = Pick<ProjectTaskTarget, "runtimeMode" | "interactionMode">;

/** A recipe for a fresh worker. No conversation or automatic trigger is associated with it. */
export const ProjectWorkerPreset = Schema.Struct({
  ...workerModes,
  id: ItemId,
  name: TrimmedNonEmptyString.check(Schema.isMaxLength(100)),
  instructions: Schema.String.check(
    Schema.isMaxLength(PROJECT_SPACE_ASSISTANT_INSTRUCTIONS_MAX_CHARS),
  ),
  instanceId: ProviderInstanceId,
  model: TrimmedNonEmptyString.check(Schema.isMaxLength(200)),
  isolation: ProjectTaskTarget.fields.isolation,
});
export type ProjectWorkerPreset = typeof ProjectWorkerPreset.Type;

/** A reference to a user-initiated send. A restart can inspect it, but never replays it. */
export const ProjectTaskDispatch = Schema.Struct({
  kind: Schema.Literals(["delegate", "followup", "review", "assistant", "batch"]),
  /** One-based position in a group of new workers sent together. */
  batchIndex: Schema.optional(
    NonNegativeInt.check(Schema.isBetween({ minimum: 1, maximum: PROJECT_SPACE_MAX_TASKS })),
  ),
  /** The user's model and workspace choice for a new worker. */
  requested: Schema.optional(ProjectTaskTarget),
  /** Derived, never a request to retry. An owner may accept a result after checking it. */
  attention: Schema.optional(Schema.Literals(["missing-worker", "different-target"])),
  /** Exact destination for a send to an existing worker or a named assistant. */
  targetThreadId: Schema.optional(ThreadId),
  /** Derived from the corresponding run. An earlier review remains linked until replaced. */
  assignedThreadId: Schema.optional(ThreadId),
  coordinatorThreadId: ThreadId,
  messageId: MessageId,
  requestedAt: Timestamp,
  /** Derived from the coordinator's projected message, independent of an RPC acknowledgement. */
  delivered: Schema.Boolean,
}).check(
  Schema.makeFilter(
    (dispatch) =>
      (dispatch.kind === "batch"
        ? dispatch.batchIndex !== undefined && dispatch.targetThreadId === undefined
        : dispatch.batchIndex === undefined) || "Invalid batch worker reference",
  ),
);
export type ProjectTaskDispatch = typeof ProjectTaskDispatch.Type;

/** An existing app-owned worker, identified by its exact parent, node and child thread. */
export const ProjectWorkerCapture = Schema.Struct({
  parentThreadId: ThreadId,
  subagentId: NodeId,
});
export type ProjectWorkerCapture = typeof ProjectWorkerCapture.Type;

/** The owner controls the task. An exact tracked run can suggest a verification step. */
export const ProjectSpaceTask = Schema.Struct({
  id: ItemId,
  title: Title,
  description: Schema.String.check(Schema.isMaxLength(PROJECT_SPACE_TASK_DESCRIPTION_MAX_CHARS)),
  status: ProjectSpaceTaskStatus,
  threadId: Schema.NullOr(ThreadId),
  reviewThreadId: Schema.optional(ThreadId),
  evidence: Schema.optional(ProjectTaskEvidence),
  review: Schema.optional(ProjectTaskEvidence),
  dispatch: Schema.optional(ProjectTaskDispatch),
  /** A checkpoint from a chat delegation. Removed when its result is recorded. */
  capture: Schema.optional(ProjectWorkerCapture),
  createdAt: Timestamp,
  updatedAt: Timestamp,
});
export type ProjectSpaceTask = typeof ProjectSpaceTask.Type;

export const ProjectSpaceContent = Schema.Struct({
  instructions: Schema.String.check(Schema.isMaxLength(PROJECT_SPACE_INSTRUCTIONS_MAX_CHARS)),
  knowledge: Schema.Array(ProjectSpaceKnowledge).check(
    Schema.isMaxLength(PROJECT_SPACE_KNOWLEDGE_MAX_DOCUMENTS),
    hasUnique((document) => document.id, "knowledge id"),
    Schema.makeFilter(
      (documents) =>
        documents.reduce((sum, { title, text }) => sum + title.length + text.length, 0) <=
          PROJECT_SPACE_KNOWLEDGE_MAX_TOTAL_CHARS ||
        `Expected at most ${PROJECT_SPACE_KNOWLEDGE_MAX_TOTAL_CHARS} characters of knowledge in total`,
    ),
  ),
  coordinatorThreadId: Schema.NullOr(ThreadId),
  /** Applies to whichever conversation currently holds this role. Never injected into workers. */
  coordinatorInstructions: Schema.optional(
    Schema.String.check(Schema.isMaxLength(PROJECT_SPACE_ASSISTANT_INSTRUCTIONS_MAX_CHARS)),
  ),
  workerPresets: Schema.optional(
    Schema.Array(ProjectWorkerPreset).check(
      Schema.isMaxLength(PROJECT_SPACE_MAX_WORKER_PRESETS),
      hasUnique((preset) => preset.id, "worker preset id"),
      hasUnique((preset) => preset.name.toLowerCase(), "worker preset name"),
    ),
  ),
  assistants: Schema.Array(ProjectSpaceAssistant).check(
    Schema.isMaxLength(PROJECT_SPACE_MAX_ASSISTANTS),
    hasUnique((assistant) => assistant.threadId, "assistant thread"),
  ),
  tasks: Schema.Array(ProjectSpaceTask).check(
    Schema.isMaxLength(PROJECT_SPACE_MAX_TASKS),
    hasUnique((task) => task.id, "task id"),
    Schema.makeFilter((tasks) => {
      const slots = tasks.flatMap(({ dispatch }) =>
        dispatch?.kind === "batch"
          ? [
              JSON.stringify([
                dispatch.coordinatorThreadId,
                dispatch.messageId,
                dispatch.batchIndex,
              ]),
            ]
          : [],
      );
      return (
        new Set(slots).size === slots.length || "A worker assignment can only belong to one task"
      );
    }),
  ),
});
export type ProjectSpaceContent = typeof ProjectSpaceContent.Type;

export const ProjectSpace = Schema.Struct({
  projectId: ProjectId,
  /** 0 until the first save. */
  revision: NonNegativeInt,
  updatedAt: Schema.NullOr(IsoDateTime),
  /** Hidden from launch and selection until the owner restores or replaces it. */
  archivedCoordinatorThreadId: Schema.optional(ThreadId),
  ...ProjectSpaceContent.fields,
});
export type ProjectSpace = typeof ProjectSpace.Type;

export const ProjectSpaceGetInput = Schema.Struct({ projectId: ProjectId });
export type ProjectSpaceGetInput = typeof ProjectSpaceGetInput.Type;

/** An on-demand view for the task dock. Never include role text, notes, prompts or evidence. */
export const PROJECT_TASK_INDEX_PAGE_SIZE = 16;
export const ProjectTaskIndexInput = Schema.Struct({
  projectIds: Schema.Array(ProjectId).check(
    Schema.isMinLength(1),
    Schema.isMaxLength(PROJECT_TASK_INDEX_PAGE_SIZE),
    hasUnique((id) => id, "project id"),
  ),
});
export type ProjectTaskIndexInput = typeof ProjectTaskIndexInput.Type;

export const ProjectTaskIndex = Schema.Array(
  Schema.Struct({
    projectId: ProjectId,
    tasks: Schema.Array(
      Schema.Struct({
        id: ItemId,
        title: Title,
        status: ProjectSpaceTaskStatus,
        updatedAt: Timestamp,
        /** A named bot can receive work without creating a new worker thread. */
        botThreadId: Schema.optional(ThreadId),
      }),
    ),
    workers: Schema.Array(
      Schema.Struct({
        threadId: ThreadId,
        title: Schema.String,
        status: OrchestrationV2TurnItemStatus,
        updatedAt: IsoDateTime,
      }),
    ),
    moreWorkers: Schema.Boolean,
  }),
);
export type ProjectTaskIndex = typeof ProjectTaskIndex.Type;

/** Replaces the editable fields if `expectedRevision` is still the stored revision. */
export const ProjectSpaceSaveInput = Schema.Struct({
  projectId: ProjectId,
  expectedRevision: NonNegativeInt,
  clearArchivedCoordinator: Schema.optional(Schema.Boolean),
  ...ProjectSpaceContent.fields,
});
export type ProjectSpaceSaveInput = typeof ProjectSpaceSaveInput.Type;

export class ProjectSpaceNotFoundError extends Schema.TaggedError<ProjectSpaceNotFoundError>()(
  "ProjectSpaceNotFoundError",
  { projectId: ProjectId },
) {
  override get message(): string {
    return "This project no longer exists.";
  }
}

export class ProjectSpaceConflictError extends Schema.TaggedError<ProjectSpaceConflictError>()(
  "ProjectSpaceConflictError",
  { projectId: ProjectId, expectedRevision: NonNegativeInt, currentRevision: NonNegativeInt },
) {
  override get message(): string {
    return "This project was changed somewhere else. Reload it and try again.";
  }
}

export class ProjectSpaceInvalidThreadError extends Schema.TaggedError<ProjectSpaceInvalidThreadError>()(
  "ProjectSpaceInvalidThreadError",
  {
    projectId: ProjectId,
    threadId: ThreadId,
    /** `child-thread`: a subagent or delegated thread cannot be the coordinator or an assistant. */
    reason: Schema.Literals([
      "not-in-project",
      "child-thread",
      "duplicate-role",
      "invalid-reviewer",
      "invalid-worker",
    ]),
  },
) {
  override get message(): string {
    switch (this.reason) {
      case "not-in-project":
        return `Thread ${this.threadId} is not in this project.`;
      case "child-thread":
        return `Thread ${this.threadId} belongs to another thread, so it cannot have a project role.`;
      case "invalid-worker":
        return "A selected worker no longer matches this project. Refresh the worker list and try again.";
      case "invalid-reviewer":
        return "Choose a separate worker to review this task.";
      case "duplicate-role":
        return `Thread ${this.threadId} cannot be both the coordinator and an assistant.`;
    }
  }
}

export class ProjectSpaceStorageError extends Schema.TaggedError<ProjectSpaceStorageError>()(
  "ProjectSpaceStorageError",
  {
    projectId: ProjectId,
    operation: Schema.Literals(["read", "save"]),
    cause: Schema.optional(Schema.Defect()),
  },
) {
  override get message(): string {
    return `Could not ${this.operation} the project's instructions and knowledge.`;
  }
}

export const ProjectSpaceGetError = Schema.Union([
  ProjectSpaceNotFoundError,
  ProjectSpaceStorageError,
]);
export type ProjectSpaceGetError = typeof ProjectSpaceGetError.Type;

export const ProjectSpaceSaveError = Schema.Union([
  ProjectSpaceNotFoundError,
  ProjectSpaceConflictError,
  ProjectSpaceInvalidThreadError,
  ProjectSpaceStorageError,
]);
export type ProjectSpaceSaveError = typeof ProjectSpaceSaveError.Type;
