import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { isThreadRunWorking } from "@t3tools/client-runtime/state/thread-inbox";
import { checkpoint, taskBrief, updateTask } from "@t3tools/client-runtime/yamare/worker-tasks";
import {
  PROJECT_SPACE_MAX_TASKS,
  PROJECT_SPACE_TASK_DESCRIPTION_MAX_CHARS as noteLimit,
  PROJECT_SPACE_TITLE_MAX_CHARS as titleLimit,
  type ProjectSpace,
  type ProjectSpaceTask,
} from "@t3tools/contracts/projectSpace";
import { T, useGT } from "gt-react";
import { GitForkIcon } from "lucide-react";
import { useRef, useState } from "react";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Textarea } from "~/components/ui/textarea";
import { randomUUID } from "~/lib/utils";
import { useThreadShell } from "~/state/entities";
import { ModelField, useModelChoice } from "./ModelField";
import type { EditorProps, TaskIntent } from "./TaskEditor";
import { HandoffForm } from "./HandoffForm";
import { TaskHeading } from "./TaskHeading";
import { newSendAttempt, useProjectActions } from "./projectSpace";
import { useWorkspaceAction } from "./useWorkspaceAction";
import { showWorkspaceDialog } from "./workspace";

function useCoordinatorSend(
  { project, space, close, open, refresh }: EditorProps,
  initial: ProjectSpace,
) {
  const gt = useGT();
  const [base] = useState(initial);
  const coordinator = base.coordinatorThreadId;
  const shell = useThreadShell(
    coordinator ? scopeThreadRef(project.environmentId, coordinator) : null,
  );
  const actions = useProjectActions(project.environmentId);
  const operation = useWorkspaceAction();
  const attempt = useRef<ReturnType<typeof newSendAttempt> | null>(null);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const waiting =
    shell &&
    (shell.hasPendingApprovals || shell.hasPendingUserInput || shell.pendingSubagentRequest);
  const unavailable =
    !coordinator || !shell || shell.archivedAt || shell.projectId !== project.projectId;
  const stale =
    space.revision > base.revision ||
    (space.revision === base.revision && coordinator !== space.coordinatorThreadId);
  const error = unconfirmed
    ? gt`Check the coordinator before retrying. This request may have arrived.`
    : stale
      ? gt`The project changed. Copy your edits and reopen this task.`
      : unavailable
        ? gt`Set up a coordinator before sending work.`
        : waiting
          ? gt`The coordinator is waiting for an answer. Open its conversation to respond.`
          : shell && isThreadRunWorking(shell)
            ? gt`Wait for the coordinator to finish its turn, or send a message in the conversation.`
            : null;

  async function send(
    makeBrief: (id: string) => string,
    record?: { task: ProjectSpaceTask; kind: "delegate" | "review" | "followup" },
  ) {
    if (!coordinator || error || !actions.canEdit) return;
    const current = (attempt.current ??= newSendAttempt());
    const text = makeBrief(current.messageId);
    let revision = base.revision;
    // Record the intent before dispatch. If the socket is lost, the server can recover
    // the exact coordinator turn from its message ID. Nothing ever retries in the background.
    if (record) {
      const task: ProjectSpaceTask = {
        ...record.task,
        status: record.kind === "review" ? "In Review" : "In Progress",
        updatedAt: current.createdAt,
        ...(record.kind === "review" ? { reviewThreadId: undefined, review: undefined } : {}),
        dispatch: {
          kind: record.kind,
          coordinatorThreadId: coordinator,
          messageId: current.messageId,
          requestedAt: current.createdAt,
          delivered: false,
        },
      };
      const saved = await actions.update(base, updateTask(base, task));
      revision = saved.revision;
    }
    try {
      await actions.message(project.projectId, coordinator, text, current, revision);
    } catch (cause) {
      setUnconfirmed(true);
      refresh();
      throw cause;
    }
    refresh();
    close();
    open(coordinator);
  }

  return {
    shell,
    base,
    send,
    run: operation.run,
    busy: operation.busy,
    disabled: !actions.canEdit || !!error || operation.busy,
    notice: (
      <>
        {(operation.error || error) && (
          <p role="alert" className="text-sm text-destructive">
            {operation.error} {error}
          </p>
        )}
        {unavailable && (
          <Button
            variant="outline"
            onClick={() => showWorkspaceDialog({ kind: "project", ref: project })}
          >
            <T>Set up coordinator</T>
          </Button>
        )}
        {!unavailable && coordinator && (waiting || unconfirmed) && (
          <Button size="sm" variant="outline" onClick={() => open(coordinator)}>
            <T>Open coordinator</T>
          </Button>
        )}
      </>
    ),
  };
}

export function WorkerEditor({
  intent,
  ...props
}: EditorProps & {
  intent: Extract<TaskIntent, { kind: "workers" }>;
}) {
  const gt = useGT();
  const { project, space, close } = props;
  const { from, worker, review } = intent;
  const delivery = useCoordinatorSend(props, intent.saved ?? space);
  const agent = useModelChoice(project, delivery.shell?.modelSelection);
  const target = worker?.threadId ?? from?.threadId ?? null;
  const targetShell = useThreadShell(target ? scopeThreadRef(project.environmentId, target) : null);
  const following = !!target && !review;
  const [title, setTitle] = useState(() => {
    const task = from?.title ?? worker?.title ?? "";
    return (review ? gt`Review · ${{ task }}` : task).slice(0, titleLimit);
  });
  // Existing notes stay personal when continuing a worker or asking a separate reviewer.
  const [description, setDescription] = useState(() => (target ? "" : (from?.description ?? "")));
  const [isolated, setIsolated] = useState(false);
  const [keep, setKeep] = useState(!!from || !!review);
  const error =
    (review || worker || target) &&
    (!target ||
      !targetShell ||
      targetShell.archivedAt ||
      targetShell.projectId !== project.projectId ||
      targetShell.lineage.relationshipToParent !== "subagent" ||
      delivery.base.coordinatorThreadId === target ||
      delivery.base.assistants.some((bot) => bot.threadId === target))
      ? gt`This worker is unavailable. Reopen its thread and check its project before continuing.`
      : targetShell &&
          (targetShell.hasPendingApprovals ||
            targetShell.hasPendingUserInput ||
            targetShell.pendingSubagentRequest ||
            isThreadRunWorking(targetShell))
        ? gt`This worker is still active. Open its thread to see what it needs.`
        : keep && !from && delivery.base.tasks.length >= PROJECT_SPACE_MAX_TASKS
          ? gt`This project has reached its task limit.`
          : null;

  const submit = async () => {
    if (error || (!following && !agent.selection)) return;
    const now = new Date().toISOString();
    const task =
      from ??
      (worker
        ? checkpoint(worker, undefined, randomUUID(), now)
        : {
            id: randomUUID(),
            title: title.trim(),
            description: description.trim(),
            status: "To Do" as const,
            createdAt: now,
            updatedAt: now,
            threadId: null,
          });
    const kind = review ? "review" : following ? "followup" : "delegate";
    await delivery.send(
      (requestId) =>
        taskBrief({
          title,
          description,
          requestId,
          environmentId: project.environmentId,
          isolation: isolated && !review ? "worktree" : "shared",
          ...(target && review ? { reviewOf: target } : {}),
          ...(target && following
            ? { followup: target }
            : agent.selection
              ? { instanceId: agent.selection.instanceId, model: agent.selection.model }
              : {}),
        }),
      keep ? { task, kind } : undefined,
    );
  };
  return (
    <div className="space-y-4 p-2">
      <TaskHeading
        title={
          review ? gt`Request independent review` : following ? gt`Follow up` : gt`New worker task`
        }
        busy={delivery.busy}
        close={close}
      />
      <fieldset className="space-y-3" disabled={delivery.busy}>
        <label className="grid gap-1.5 text-sm font-medium">
          <T>Task</T>
          <Input
            value={title}
            aria-label={gt`Task title`}
            placeholder={gt`What needs doing?`}
            maxLength={titleLimit}
            onChange={(event) => setTitle(event.target.value)}
          />
        </label>
        <label className="grid gap-1.5 text-sm font-medium">
          {review ? gt`Review criteria` : gt`Instructions for the worker`}
          <Textarea
            rows={5}
            value={description}
            maxLength={noteLimit}
            placeholder={
              review
                ? gt`What should the reviewer check independently?`
                : following
                  ? gt`What should this worker do next?`
                  : gt`Include constraints, what to verify and what to return…`
            }
            onChange={(event) => setDescription(event.target.value)}
          />
        </label>
        {!following && (
          <ModelField {...agent} label={review ? gt`Reviewer model` : gt`Worker model`} />
        )}
        {!review && !following && (
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={isolated}
              onChange={(event) => setIsolated(event.target.checked)}
            />
            <GitForkIcon className="size-4 text-muted-foreground" />
            <T>Use a separate Git worktree</T>
          </label>
        )}
        {!from && !review && (
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={keep}
              onChange={(event) => setKeep(event.target.checked)}
            />
            <T>Track in My tasks</T>
          </label>
        )}
      </fieldset>
      <p className="text-xs leading-relaxed text-muted-foreground">
        {review
          ? gt`The coordinator will ask a fresh worker to verify the original conversation and evidence. Your notes stay private. Track the review in My tasks.`
          : following
            ? gt`The coordinator will send your request to this worker’s existing thread.`
            : isolated
              ? gt`The coordinator will request a worker on the chosen model. Its worktree starts at the last commit.`
              : gt`The coordinator will request a worker on the chosen model. The worker shares this project folder.`}
      </p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {target && error && (
        <Button size="sm" variant="outline" onClick={() => props.open(target)}>
          <T>Open worker</T>
        </Button>
      )}
      {delivery.notice}
      <div className="flex flex-wrap justify-end gap-2">
        <Button size="sm" variant="ghost-muted" disabled={delivery.busy} onClick={close}>
          <T>Cancel</T>
        </Button>
        <Button
          size="sm"
          disabled={
            delivery.disabled ||
            !!error ||
            !title.trim() ||
            (following ? !description.trim() : !agent.selection)
          }
          onClick={() => void delivery.run(submit)}
        >
          {delivery.busy ? gt`Working…` : review ? gt`Request review` : gt`Send to coordinator`}
        </Button>
      </div>
    </div>
  );
}

export function HandoffEditor(props: EditorProps) {
  const delivery = useCoordinatorSend(props, props.space);
  return (
    <HandoffForm
      environmentId={props.project.environmentId}
      entries={delivery.base.tasks}
      busy={delivery.busy}
      disabled={delivery.disabled}
      close={props.close}
      notice={delivery.notice}
      send={(brief) => void delivery.run(() => delivery.send(() => brief))}
    />
  );
}

export function CheckInEditor({ brief, ...props }: EditorProps & { brief: string }) {
  const gt = useGT();
  const delivery = useCoordinatorSend(props, props.space);
  const [message, setMessage] = useState(brief);
  const tooLong = message.length > 24_000;
  return (
    <div className="space-y-4 p-2">
      <TaskHeading
        title={gt`Check in with the coordinator`}
        busy={delivery.busy}
        close={props.close}
      />
      <p className="text-sm text-muted-foreground">
        <T>
          Review the snapshot of matching workers. The coordinator will be asked for a status
          report. Your personal notes stay private.
        </T>
      </p>
      <label className="grid gap-1.5 text-sm font-medium">
        <T>Check-in message</T>
        <Textarea
          aria-label={gt`Check-in message`}
          value={message}
          rows={13}
          disabled={delivery.busy}
          onChange={(event) => setMessage(event.target.value)}
        />
      </label>
      {tooLong && (
        <p role="alert" className="text-sm text-destructive">
          <T>Shorten the message or filter the worker list before checking in.</T>
        </p>
      )}
      {delivery.notice}
      <div className="flex flex-wrap justify-end gap-2">
        <Button size="sm" variant="outline" disabled={delivery.busy} onClick={props.close}>
          <T>Cancel</T>
        </Button>
        <Button
          size="sm"
          disabled={delivery.disabled || tooLong || !message.trim()}
          onClick={() => void delivery.run(() => delivery.send(() => message.trim()))}
        >
          {delivery.busy ? gt`Working…` : gt`Request status`}
        </Button>
      </div>
    </div>
  );
}
