import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { isThreadRunWorking } from "@t3tools/client-runtime/state/thread-inbox";
import {
  batchBrief,
  checkpoint,
  restoreUnsentAssignments,
  taskBrief,
  updateTask,
  workerModes,
} from "@t3tools/client-runtime/yamare/worker-tasks";
import {
  PROJECT_SPACE_MAX_TASKS,
  PROJECT_SPACE_TASK_DESCRIPTION_MAX_CHARS as noteLimit,
  PROJECT_SPACE_TITLE_MAX_CHARS as titleLimit,
  type ProjectSpace,
  type ProjectSpaceContent,
  type ProjectSpaceTask,
  type ProjectTaskDispatch,
  type ProjectTaskTarget,
  type ProjectWorkerPreset,
  type WorkerModes,
} from "@t3tools/contracts/projectSpace";
import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import { T, useGT } from "gt-react";
import { GitForkIcon } from "lucide-react";
import { useRef, useState } from "react";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Textarea } from "~/components/ui/textarea";
import { newMessageId, randomUUID } from "~/lib/utils";
import { useLinkedThread } from "./useLinkedThread";
import { ModelField, useModelChoice } from "./ModelField";
import { ConversationSettings } from "./ConversationControls";
import type { EditorProps, TaskIntent } from "./TaskEditor";
import { AssigneeField, WorkerPresetPicker } from "./WorkerPresetPicker";
import { WorkerAccess, workerModesAvailable } from "./WorkerAccess";
import { BatchForm } from "./BatchForm";
import { HandoffForm } from "./HandoffForm";
import { TaskHeading } from "./TaskHeading";
import { newSendAttempt, useProjectActions } from "./projectSpace";
import { useWorkspaceAction } from "./useWorkspaceAction";
import { usePendingSettings } from "./roleSettings";
import { showWorkspaceDialog, type AssignmentChoice } from "./workspace";

function useCoordinatorSend(
  { project, space, close, open, refresh }: EditorProps,
  initial: ProjectSpace,
) {
  const gt = useGT();
  const [base] = useState(initial);
  const [messageId] = useState(newMessageId);
  const coordinator = base.coordinatorThreadId;
  const shell = useLinkedThread(
    coordinator ? scopeThreadRef(project.environmentId, coordinator) : null,
  );
  const actions = useProjectActions(project.environmentId);
  const pending = usePendingSettings(shell);
  const operation = useWorkspaceAction("task");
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
        : pending
          ? gt`The coordinator has pending changes to its model or permissions. Resolve them in the conversation first.`
          : waiting
            ? gt`The coordinator is waiting for an answer. Open its conversation to respond.`
            : shell && isThreadRunWorking(shell)
              ? gt`Wait for the coordinator to finish its turn, or send a message in the conversation.`
              : null;

  async function send(
    makeBrief: (id: string) => string,
    records: ReadonlyArray<{
      task: ProjectSpaceTask;
      kind: ProjectTaskDispatch["kind"];
      targetThreadId?: ThreadId;
      requested?: ProjectTaskTarget;
    }> = [],
  ) {
    if (!coordinator || error || !actions.canEdit) return;
    const current = (attempt.current ??= newSendAttempt(messageId));
    const text = makeBrief(current.messageId);
    let saved = base;
    // Record the intent before dispatch. If the socket is lost, the server can recover
    // the exact coordinator turn from its message ID. Nothing ever retries in the background.
    if (records.length) {
      // Save every assignment in one revision before making the single coordinator request.
      let content: ProjectSpaceContent = base;
      for (const [index, record] of records.entries()) {
        const task: ProjectSpaceTask = {
          ...record.task,
          status: record.kind === "review" ? "In Review" : "In Progress",
          updatedAt: current.createdAt,
          capture: undefined,
          // Keep any earlier review attached until the new reviewer supplies evidence.
          dispatch: {
            kind: record.kind,
            ...(record.requested ? { requested: record.requested } : {}),
            ...(record.kind === "batch" ? { batchIndex: index + 1 } : {}),
            ...(record.targetThreadId ? { targetThreadId: record.targetThreadId } : {}),
            coordinatorThreadId: coordinator,
            messageId: current.messageId,
            requestedAt: current.createdAt,
            delivered: false,
          },
        };
        content = updateTask(content, task);
      }
      saved = await actions.update(base, content);
    }
    const unsent = await actions
      .message(
        project.projectId,
        coordinator,
        text,
        current,
        saved.revision,
        records[0]?.targetThreadId,
      )
      .catch((cause: unknown) => {
        setUnconfirmed(true);
        refresh();
        throw cause;
      });
    if (unsent) {
      if (records.length) {
        const latest = unsent.space ?? saved;
        const originals = records.map(
          ({ task }) => base.tasks.find((item) => item.id === task.id) ?? task,
        );
        const rollback = restoreUnsentAssignments(latest, originals, current.messageId);
        if (!rollback || !(await actions.update(latest, rollback).catch(() => null))) {
          refresh();
          throw new Error(
            gt`Nothing was sent. Check My tasks and clear the unsent requests before trying again.`,
          );
        }
      }
      refresh();
      throw unsent.error;
    }
    refresh();
    close();
    open(coordinator);
  }

  return {
    shell,
    messageId,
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
            onClick={() => showWorkspaceDialog({ kind: "project", ref: project, setup: "choose" })}
          >
            <T>Set up coordinator</T>
          </Button>
        )}
        {!unavailable && coordinator && (waiting || unconfirmed || pending) && (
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
  const [choice, setChoice] = useState<AssignmentChoice | undefined>(intent.choice);
  const preset =
    choice?.kind === "preset"
      ? delivery.base.workerPresets?.find((item) => item.id === choice.id)
      : undefined;
  const agent = useModelChoice(project, delivery.shell?.modelSelection ?? null, preset);
  const previous = worker?.threadId ?? from?.threadId ?? null;
  const target = previous ?? (choice?.kind === "bot" ? choice.threadId : null);
  const targetShell = useLinkedThread(
    target ? scopeThreadRef(project.environmentId, target) : null,
  );
  const bot = delivery.base.assistants.find(({ threadId }) => threadId === target);
  const following = !!previous && !review;
  const direct = !!target && !review;
  const pending = usePendingSettings(direct ? targetShell : null);
  const [title, setTitle] = useState(() => {
    const task = from?.title ?? worker?.title ?? "";
    return (review ? gt`Review · ${{ task }}` : task).slice(0, titleLimit);
  });
  // Existing notes stay personal when continuing a worker or asking a separate reviewer.
  const [description, setDescription] = useState("");
  const [isolated, setIsolated] = useState(preset?.isolation === "worktree");
  const [modes, setModes] = useState<WorkerModes>(() => workerModes(preset));
  const limits = agent.modesEnabled
    ? { coordinator: delivery.shell, policy: agent.policy }
    : undefined;
  const valid = direct || workerModesAvailable(modes, limits, agent.entries, agent.selection);
  const requireTracking = !direct && !!(modes.runtimeMode || modes.interactionMode);
  const choosePreset = (next: ProjectWorkerPreset | undefined) => {
    setModes(workerModes(next));
    setChoice(next ? { kind: "preset", id: next.id } : undefined);
    agent.setPicked(next ?? null);
    setIsolated(next?.isolation === "worktree");
  };
  const [track, setTrack] = useState(true);
  const keep = track || !!bot || requireTracking;
  const error = pending
    ? gt`This conversation has pending changes to its model or permissions. Resolve them before sending the task.`
    : (choice?.kind === "preset" && !preset) || (choice?.kind === "bot" && !bot)
      ? gt`This assignment is unavailable. Choose a different worker or bot.`
      : (review || worker || target) &&
          (!target ||
            !targetShell ||
            targetShell.archivedAt ||
            targetShell.projectId !== project.projectId ||
            (bot
              ? targetShell.lineage.relationshipToParent === "subagent" ||
                !!targetShell.delegatedFrom
              : targetShell.lineage.relationshipToParent !== "subagent") ||
            delivery.base.coordinatorThreadId === target)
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
    if (error || !valid || (!direct && !agent.selection)) return;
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
    const requested: ProjectTaskTarget | undefined =
      !direct && agent.selection
        ? {
            ...workerModes(modes),
            instanceId: agent.selection.instanceId,
            model: agent.selection.model,
            isolation: isolated ? "worktree" : "shared",
          }
        : undefined;
    const kind = review ? "review" : bot ? "assistant" : following ? "followup" : "delegate";
    await delivery.send(
      (requestId) =>
        taskBrief({
          title,
          description,
          ...(!direct && preset ? { workerInstructions: preset.instructions } : {}),
          requestId,
          environmentId: project.environmentId,
          ...workerModes(requested),
          isolation: requested?.isolation ?? "shared",
          ...(target && review ? { reviewOf: target } : {}),
          ...(target && direct
            ? { followup: target, ...(bot ? { assistantName: bot.name } : {}) }
            : requested
              ? { instanceId: requested.instanceId, model: requested.model }
              : {}),
        }),
      keep
        ? [
            {
              task: bot && direct ? { ...task, threadId: bot.threadId } : task,
              kind,
              ...(requested ? { requested } : {}),
              ...(target && direct ? { targetThreadId: target } : {}),
            },
          ]
        : [],
    );
  };
  return (
    <div className="space-y-4 p-2">
      <TaskHeading
        title={
          review ? gt`Request independent review` : following ? gt`Follow up` : gt`Delegate a task`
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
        {!previous && !review && (
          <AssigneeField
            assistants={delivery.base.assistants}
            presets={delivery.base.workerPresets}
            choice={choice}
            choose={(next) => {
              if (next?.kind === "bot") setChoice(next);
              else choosePreset(delivery.base.workerPresets?.find(({ id }) => id === next?.id));
            }}
          />
        )}
        <label className="grid gap-1.5 text-sm font-medium">
          {review ? gt`Review criteria` : bot ? gt`Instructions` : gt`Instructions for the worker`}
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
        {!previous && !review && from?.description && !description && (
          <Button size="xs" variant="outline" onClick={() => setDescription(from.description)}>
            <T>Include task notes</T>
          </Button>
        )}
        {direct && targetShell && !error && (
          <ConversationSettings thread={targetShell} entries={agent.entries} />
        )}
        {!direct && (
          <>
            {review && (
              <WorkerPresetPicker
                presets={delivery.base.workerPresets}
                selected={preset}
                pick={choosePreset}
              />
            )}
            <ModelField {...agent} label={review ? gt`Reviewer model` : gt`Worker model`} />
            <WorkerAccess
              limits={limits}
              models={agent.entries}
              model={agent.selection}
              modes={modes}
              change={setModes}
            />
          </>
        )}
        {!direct && (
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
        {!from && !review && !bot && (
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={keep}
              disabled={requireTracking}
              onChange={(event) => setTrack(event.target.checked)}
            />
            {requireTracking ? (
              <T>Tracked in My tasks to verify the worker settings</T>
            ) : (
              <T>Track in My tasks</T>
            )}
          </label>
        )}
      </fieldset>
      <p className="text-xs leading-relaxed text-muted-foreground">
        {review
          ? gt`The coordinator will ask a fresh worker to verify the original conversation and evidence. Your notes stay private. Track the review in My tasks.`
          : bot
            ? gt`The coordinator will send this to the bot and save its reply in My tasks.`
            : following
              ? gt`The coordinator will send your request to this worker’s existing thread.`
              : isolated
                ? gt`The coordinator will request a worker on the chosen model. Its worktree starts at the last commit.`
                : gt`The coordinator will request a worker on the chosen model. The worker shares this project folder.`}
      </p>
      {review && isolated && (
        <p className="text-xs text-muted-foreground">
          <T>
            A separate worktree starts at the last commit. Share the folder to review uncommitted
            changes.
          </T>
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {target && error && (
        <Button
          size="sm"
          variant="outline"
          onClick={() =>
            pending && bot
              ? showWorkspaceDialog({ kind: "bot", ref: project, threadId: target })
              : props.open(target)
          }
        >
          {pending && bot
            ? gt`Edit ${{ name: bot.name }}`
            : bot
              ? gt`Open ${{ name: bot.name }}`
              : gt`Open worker`}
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
            !valid ||
            (following ? !description.trim() : !direct && !agent.selection)
          }
          onClick={() => void delivery.run(submit)}
        >
          {delivery.busy ? gt`Working…` : review ? gt`Request review` : gt`Send to coordinator`}
        </Button>
      </div>
    </div>
  );
}

export function BatchEditor({ ids, ...props }: EditorProps & { ids: readonly string[] }) {
  const delivery = useCoordinatorSend(props, props.space);
  const agent = useModelChoice(props.project, delivery.shell?.modelSelection ?? null);
  const allowed = new Set(ids);
  return (
    <BatchForm
      messageId={delivery.messageId}
      entries={delivery.base.tasks.filter((task) => allowed.has(task.id))}
      models={agent.entries}
      presets={delivery.base.workerPresets}
      suggested={agent.selection}
      limits={
        agent.modesEnabled ? { coordinator: delivery.shell, policy: agent.policy } : undefined
      }
      busy={delivery.busy}
      disabled={delivery.disabled}
      close={props.close}
      notice={delivery.notice}
      send={(selected) =>
        void delivery.run(() =>
          delivery.send(
            (id) =>
              batchBrief(
                id,
                selected.map(({ assignment }) => assignment),
              ),
            selected.map(({ task, assignment: { instanceId, model, isolation, ...other } }) => ({
              task,
              kind: "batch",
              requested: { instanceId, model, isolation, ...workerModes(other) },
            })),
          ),
        )
      }
    />
  );
}

export function HandoffEditor({ ids, ...props }: EditorProps & { ids: readonly string[] }) {
  const delivery = useCoordinatorSend(props, props.space);
  return (
    <HandoffForm
      environmentId={props.project.environmentId}
      entries={delivery.base.tasks.filter((task) => ids.includes(task.id))}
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
