import {
  checkpoint,
  updateTask,
  type WorkerTask,
  type WorkerCandidate,
} from "@t3tools/client-runtime/yamare/worker-tasks";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedProjectRef } from "@t3tools/contracts/environment";
import {
  PROJECT_SPACE_MAX_TASKS,
  PROJECT_SPACE_TASK_DESCRIPTION_MAX_CHARS as maxDescription,
  PROJECT_SPACE_TITLE_MAX_CHARS as maxTitle,
  ProjectSpaceTaskStatus,
  type ProjectSpace,
  type ProjectSpaceTask,
  type ProjectTaskEvidence,
} from "@t3tools/contracts/projectSpace";
import { T, useGT } from "gt-react";
import { ArrowUpRightIcon, CheckCheckIcon, ClipboardCheckIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Textarea } from "~/components/ui/textarea";
import { randomUUID } from "~/lib/utils";
import { SELECT_STYLE } from "./ModelField";
import { useStatusLabels } from "./TaskList";
import { useProjectActions } from "./projectSpace";
import { useWorkspaceAction } from "./useWorkspaceAction";
import { CaptureWorkers } from "./CaptureWorkers";
import { TaskResult } from "./TaskResult";
import { TaskHeading } from "./TaskHeading";
import { BatchEditor, CheckInEditor, HandoffEditor, WorkerEditor } from "./TaskSend";
import type { AssignmentChoice } from "./workspace";

export type TaskIntent =
  | { kind: "mine"; task?: ProjectSpaceTask; checkpoint?: WorkerTask }
  | {
      kind: "workers";
      choice?: AssignmentChoice;
      from?: ProjectSpaceTask;
      worker?: WorkerTask;
      review?: boolean;
      saved?: ProjectSpace;
    }
  | { kind: "capture"; workers: readonly WorkerCandidate[] }
  | { kind: "batch"; ids: readonly string[] }
  | { kind: "handoff"; ids: readonly string[] }
  | { kind: "checkin"; brief: string };

export interface EditorProps {
  project: ScopedProjectRef;
  space: ProjectSpace;
  close: () => void;
  open: (id: ThreadId) => void;
  refresh: () => void;
}

export function TaskEditor({
  intent,
  edit,
  ...props
}: EditorProps & {
  intent: TaskIntent;
  edit: (intent: TaskIntent) => void;
}) {
  if (intent.kind === "checkin") return <CheckInEditor {...props} brief={intent.brief} />;
  if (intent.kind === "capture") return <CaptureWorkers {...props} workers={intent.workers} />;
  if (intent.kind === "batch") return <BatchEditor {...props} ids={intent.ids} />;
  if (intent.kind === "handoff") return <HandoffEditor {...props} ids={intent.ids} />;
  if (intent.kind === "workers") return <WorkerEditor {...props} intent={intent} />;
  return <PersonalEditor {...props} intent={intent} edit={edit} />;
}

function Evidence({
  evidence,
  review,
  outdated,
  environmentId,
  threadId,
}: {
  evidence: ProjectTaskEvidence;
  review?: boolean;
  outdated?: boolean;
  environmentId: EnvironmentId;
  threadId: ThreadId | null;
}) {
  const gt = useGT();
  return (
    <section className="space-y-1.5 rounded-lg border p-3">
      <div className="flex items-center gap-1.5 text-xs font-medium">
        {review ? (
          <CheckCheckIcon className="size-3.5" />
        ) : (
          <ClipboardCheckIcon className="size-3.5" />
        )}
        {review ? gt`Independent review` : gt`Worker evidence`}
      </div>
      <p className="text-2xs text-muted-foreground break-words">
        {[evidence.model, new Date(evidence.recordedAt).toLocaleString()]
          .filter(Boolean)
          .join(" · ")}
      </p>
      {outdated && (
        <p className="text-xs font-medium text-foreground">
          <T>This review predates the latest worker result.</T>
        </p>
      )}
      <TaskResult environmentId={environmentId} threadId={threadId} text={evidence.text} />
      {evidence.partial && (
        <p className="text-xs text-muted-foreground">
          <T>Excerpt only. Open the linked thread for the full result.</T>
        </p>
      )}
    </section>
  );
}

function PersonalEditor({
  project,
  space,
  intent,
  close,
  open,
  edit,
  refresh,
}: EditorProps & {
  intent: Extract<TaskIntent, { kind: "mine" }>;
  edit: (intent: TaskIntent) => void;
}) {
  const gt = useGT();
  const labels = useStatusLabels();
  const actions = useProjectActions(project.environmentId);
  const operation = useWorkspaceAction("task");
  const [base] = useState(space);
  const [initial] = useState<ProjectSpaceTask>(() => {
    const at = new Date().toISOString();
    if (intent.checkpoint) return checkpoint(intent.checkpoint, intent.task, randomUUID(), at);
    return (
      intent.task ??
      ({
        id: randomUUID(),
        title: "",
        description: "",
        threadId: null,
        createdAt: at,
        updatedAt: at,
        status: "To Do",
      } satisfies ProjectSpaceTask)
    );
  });
  const [title, setTitle] = useState(initial.title);
  const [description, setDescription] = useState(initial.description);
  const [chosenStatus, setStatus] = useState<ProjectSpaceTaskStatus | null>(null);
  const [confirming, setConfirming] = useState<"delete" | "clear" | null>(null);
  const [cleared, setCleared] = useState(false);
  const stale = base.revision !== space.revision;
  // A receipt can resolve without a content revision while this editor is open.
  const current = space.tasks.find((task) => task.id === initial.id);
  const snapshot = current && !intent.checkpoint && !stale ? current : initial;
  const status = chosenStatus ?? snapshot.status;
  const dispatch = cleared ? undefined : snapshot.dispatch;
  const linked = snapshot.threadId;
  const reviewer = snapshot.reviewThreadId;
  const latestReview = dispatch?.kind === "review" ? dispatch.assignedThreadId : null;
  const pending = dispatch && (!dispatch.delivered || !dispatch.assignedThreadId);
  const error = stale
    ? gt`The project changed. Copy your edits and reopen this task.`
    : !intent.task && base.tasks.length >= PROJECT_SPACE_MAX_TASKS
      ? gt`This project has reached its task limit.`
      : null;
  const disabled = !actions.canEdit || operation.busy || !title.trim() || !!error;
  const save = async (send?: "delegate" | "review") => {
    const task: ProjectSpaceTask = {
      ...snapshot,
      title: title.trim(),
      description: description.trim(),
      status,
      updatedAt: new Date().toISOString(),
      threadId: linked,
      reviewThreadId: reviewer,
      dispatch,
    };
    const saved = await actions.update(base, updateTask(space, task));
    if (send) edit({ kind: "workers", from: task, saved, review: send === "review" });
    else close();
  };
  const remove = async () => {
    await actions.update(base, {
      ...base,
      tasks: space.tasks.filter((item) => item.id !== initial.id),
    });
    close();
  };
  const heading = intent.checkpoint
    ? intent.task
      ? gt`Update checkpoint`
      : gt`Save checkpoint`
    : intent.task
      ? gt`Edit task`
      : gt`New task`;
  return (
    <div className="space-y-4 p-2">
      <TaskHeading title={heading} busy={operation.busy} close={close} />
      <fieldset className="space-y-3" disabled={operation.busy || !actions.canEdit}>
        <label className="grid gap-1.5 text-sm font-medium">
          <T>Task</T>
          <Input
            value={title}
            aria-label={gt`Task title`}
            placeholder={gt`What needs doing?`}
            maxLength={maxTitle}
            onChange={(event) => setTitle(event.target.value)}
          />
        </label>
        <label className="grid gap-1.5 text-sm font-medium">
          <T>Notes and decisions</T>
          <Textarea
            rows={4}
            value={description}
            maxLength={maxDescription}
            placeholder={gt`Current state, decisions and next steps…`}
            onChange={(event) => setDescription(event.target.value)}
          />
        </label>
        <label className="grid gap-1.5 text-sm font-medium">
          <T>Status</T>
          <select
            className={SELECT_STYLE}
            value={status}
            aria-label={gt`Task status`}
            onChange={(event) =>
              setStatus(
                ProjectSpaceTaskStatus.literals.find((value) => value === event.target.value) ??
                  status,
              )
            }
          >
            {ProjectSpaceTaskStatus.literals.map((value) => (
              <option key={value} value={value}>
                {labels[value]}
              </option>
            ))}
          </select>
        </label>
      </fieldset>
      {dispatch && (
        <div className="space-y-1.5 text-xs text-muted-foreground">
          <p>
            {dispatch.delivered
              ? gt`Sent to coordinator · ${{ time: new Date(dispatch.requestedAt).toLocaleString() }}`
              : gt`Delivery unconfirmed. Check the coordinator before sending again.`}
          </p>
          {dispatch.attention === "different-target" && dispatch.requested && (
            <p role="alert" className="text-destructive">
              {gt`The worker’s model or workspace differs from your request. Check the conversation before accepting the result.`}{" "}
              {dispatch.requested.instanceId} · {dispatch.requested.model} ·{" "}
              {dispatch.requested.isolation === "worktree"
                ? gt`Separate worktree`
                : gt`Shared folder`}
            </p>
          )}
          {pending && dispatch.delivered && (
            <p>
              {dispatch.kind === "batch"
                ? gt`No matching worker yet. Check the coordinator before retrying this assignment.`
                : gt`Waiting for a single matching worker. Check the conversation if several workers were launched.`}
            </p>
          )}
          {pending && (
            <div className="flex flex-wrap gap-1">
              <Button size="xs" variant="outline" onClick={refresh}>
                <T>Refresh</T>
              </Button>
              <Button
                size="xs"
                variant="outline"
                onClick={() => open(dispatch.coordinatorThreadId)}
              >
                <T>Check conversation</T>
              </Button>
              {actions.canEdit && (
                <Button
                  size="xs"
                  variant="ghost-muted"
                  disabled={operation.busy}
                  onClick={() => setConfirming("clear")}
                >
                  <T>Clear request</T>
                </Button>
              )}
            </div>
          )}
        </div>
      )}
      {snapshot.evidence && (
        <Evidence
          evidence={snapshot.evidence}
          environmentId={project.environmentId}
          threadId={linked}
        />
      )}
      {snapshot.review && (
        <Evidence
          evidence={snapshot.review}
          outdated={
            !!snapshot.evidence &&
            Date.parse(snapshot.review.recordedAt) < Date.parse(snapshot.evidence.recordedAt)
          }
          environmentId={project.environmentId}
          threadId={reviewer ?? null}
          review
        />
      )}
      {(linked || reviewer) && (
        <div className="flex flex-wrap gap-1.5">
          {linked && (
            <Button variant="outline" size="xs" onClick={() => open(linked)}>
              <ArrowUpRightIcon />
              <T>Open worker</T>
            </Button>
          )}
          {latestReview && latestReview !== reviewer && (
            <Button variant="outline" size="xs" onClick={() => open(latestReview)}>
              <ArrowUpRightIcon />
              <T>Open latest reviewer</T>
            </Button>
          )}
          {reviewer && (
            <Button variant="outline" size="xs" onClick={() => open(reviewer)}>
              <ArrowUpRightIcon />
              <T>Open reviewer</T>
            </Button>
          )}
        </div>
      )}
      {base.coordinatorThreadId && actions.canEdit && !pending && !confirming && (
        <div className="flex flex-wrap gap-1.5">
          <Button
            size="sm"
            variant="outline"
            disabled={disabled}
            onClick={() => void operation.run(() => save("delegate"))}
          >
            {linked ? gt`Follow up…` : gt`Delegate…`}
          </Button>
          {linked && (
            <Button
              size="sm"
              variant="outline"
              disabled={disabled}
              onClick={() => void operation.run(() => save("review"))}
            >
              <T>Request review…</T>
            </Button>
          )}
        </div>
      )}
      {(operation.error || error) && (
        <p role="alert" className="text-sm text-destructive">
          {operation.error ?? error}
        </p>
      )}
      {confirming && (
        <p className="text-sm">
          {confirming === "clear"
            ? gt`Remove the delivery notice? Any work already started will continue. Save the task to apply this change.`
            : gt`Delete this task and its notes? Linked conversations will stay in Threads.`}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {intent.task && actions.canEdit && confirming !== "clear" && (
          <Button
            size="sm"
            variant="ghost-destructive"
            className="me-auto"
            disabled={operation.busy || stale}
            onClick={() =>
              confirming === "delete" ? void operation.run(remove) : setConfirming("delete")
            }
          >
            {confirming === "delete" ? gt`Confirm deletion` : gt`Delete`}
          </Button>
        )}
        {confirming === "clear" && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setCleared(true);
              setConfirming(null);
            }}
          >
            <T>Remove notice</T>
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost-muted"
          disabled={operation.busy}
          onClick={confirming ? () => setConfirming(null) : close}
        >
          <T>Cancel</T>
        </Button>
        {!confirming && actions.canEdit && (
          <Button size="sm" disabled={disabled} onClick={() => void operation.run(() => save())}>
            {operation.busy ? gt`Working…` : gt`Save task`}
          </Button>
        )}
      </div>
    </div>
  );
}
