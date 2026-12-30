import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { isThreadRunWorking } from "@t3tools/client-runtime/state/thread-inbox";
import {
  taskBrief,
  updateTask,
  type WorkerTask,
} from "@t3tools/client-runtime/yamare/worker-tasks";
import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedProjectRef } from "@t3tools/contracts/environment";
import {
  PROJECT_SPACE_MAX_TASKS,
  PROJECT_SPACE_TASK_DESCRIPTION_MAX_CHARS as maxDescription,
  PROJECT_SPACE_TITLE_MAX_CHARS as maxTitle,
  ProjectSpaceTaskStatus,
  type ProjectSpace,
  type ProjectSpaceTask,
} from "@t3tools/contracts/projectSpace";
import { T, useGT } from "gt-react";
import { ArrowLeftIcon, ArrowUpRightIcon, GitForkIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Textarea } from "~/components/ui/textarea";
import { randomUUID } from "~/lib/utils";
import { useThreadShell } from "~/state/entities";
import { ModelField, SELECT_STYLE, useModelChoice } from "./ModelField";
import { useStatusLabels } from "./TaskList";
import { useProjectActions } from "./projectSpace";
import { useWorkspaceAction } from "./useWorkspaceAction";
import { showWorkspaceDialog } from "./workspace";

export type TaskIntent =
  | { kind: "mine"; task?: ProjectSpaceTask; checkpoint?: WorkerTask }
  | { kind: "workers"; from?: ProjectSpaceTask; followup?: WorkerTask };

export function TaskEditor({
  project,
  space,
  intent,
  close,
  open,
  onDelegate,
}: {
  project: ScopedProjectRef;
  space: ProjectSpace;
  intent: TaskIntent;
  close: () => void;
  open: (id: ThreadId) => void;
  onDelegate: (from: ProjectSpaceTask) => void;
}) {
  const gt = useGT();
  const labels = useStatusLabels();
  const actions = useProjectActions(project.environmentId);
  const operation = useWorkspaceAction();
  const [base] = useState(space);
  const coordinator = base.coordinatorThreadId;
  const shell = useThreadShell(
    coordinator ? scopeThreadRef(project.environmentId, coordinator) : null,
  );
  const agent = useModelChoice(project, shell?.modelSelection);
  const mine = intent.kind === "mine";
  const record = mine ? intent.task : intent.from;
  const worker = mine ? intent.checkpoint : intent.followup;
  const linked = record?.threadId ?? worker?.threadId ?? null;
  const [title, setTitle] = useState(() =>
    (record?.title ?? worker?.title ?? "").slice(0, maxTitle),
  );
  const [description, setDescription] = useState(() =>
    (
      record?.description ??
      (mine && worker ? [worker.description, worker.result].filter(Boolean).join("\n\n") : "")
    ).slice(0, maxDescription),
  );
  const [status, setStatus] = useState<ProjectSpaceTaskStatus>(
    record?.status ??
      (worker
        ? worker.status === "Done"
          ? "To Verify"
          : worker.row.active
            ? "In Progress"
            : "Needs You"
        : "To Do"),
  );
  const [isolated, setIsolated] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const stale = mine ? base.revision !== space.revision : coordinator !== space.coordinatorThreadId;
  const maxed = mine && !record && base.tasks.length >= PROJECT_SPACE_MAX_TASKS;
  const waiting =
    shell &&
    (shell.hasPendingApprovals || shell.hasPendingUserInput || shell.pendingSubagentRequest);
  const unavailable =
    !coordinator || !shell || shell.archivedAt || shell.projectId !== project.projectId;
  const busy = operation.busy;
  const error = stale
    ? gt`The project changed. Copy your edits and reopen this task.`
    : maxed
      ? gt`This project has reached its task limit.`
      : !mine && unavailable
        ? gt`Set up a coordinator before sending work.`
        : !mine && waiting
          ? gt`The coordinator is waiting for an answer. Open its conversation to respond.`
          : !mine && shell && isThreadRunWorking(shell)
            ? gt`Wait for the coordinator to finish its turn, or send a message in the conversation.`
            : null;

  const save = async (delegate: boolean) => {
    const now = new Date().toISOString();
    const task = {
      id: record?.id ?? randomUUID(),
      title: title.trim(),
      description: description.trim(),
      status,
      createdAt: record?.createdAt ?? now,
      updatedAt: now,
      threadId: linked,
    };
    await actions.update(base, updateTask(base, task));
    if (delegate) onDelegate(task);
    else close();
  };
  const submit = async () => {
    if (mine) return save(false);
    if (!coordinator || (!worker && !agent.selection)) return;
    await actions.message(
      project.projectId,
      coordinator,
      taskBrief({
        title,
        description,
        isolation: isolated ? "worktree" : "shared",
        ...(worker?.threadId
          ? { followup: worker.threadId }
          : agent.selection
            ? {
                instanceId: agent.selection.instanceId,
                model: agent.selection.model,
              }
            : {}),
      }),
    );
    close();
    open(coordinator);
  };
  const remove = async () => {
    if (!record) return;
    await actions.update(base, {
      ...base,
      tasks: base.tasks.filter((item) => item.id !== record.id),
    });
    close();
  };
  const disabled = !actions.canEdit || busy || !title.trim() || !!error;
  const heading = mine
    ? record
      ? gt`Edit task`
      : worker
        ? gt`Save checkpoint`
        : gt`New task`
    : worker
      ? gt`Follow up`
      : gt`New worker task`;
  return (
    <div className="space-y-4 p-2">
      <div className="flex items-center gap-1">
        <Button
          size="icon-sm"
          variant="ghost-muted"
          aria-label={gt`Back to tasks`}
          disabled={busy}
          onClick={close}
        >
          <ArrowLeftIcon />
        </Button>
        <h3 className="text-sm font-semibold">{heading}</h3>
      </div>
      <fieldset className="space-y-3" disabled={busy || !actions.canEdit}>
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
          {mine ? gt`Notes and evidence` : gt`Instructions for the worker`}
          <Textarea
            rows={5}
            value={description}
            maxLength={maxDescription}
            placeholder={
              mine
                ? gt`Current state, decisions and next steps…`
                : gt`Include constraints, what to verify and what to return…`
            }
            onChange={(event) => setDescription(event.target.value)}
          />
        </label>
        {mine && (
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
        )}
        {!mine && !worker && (
          <>
            <ModelField {...agent} label={gt`Worker model`} />
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={isolated}
                onChange={(event) => setIsolated(event.target.checked)}
              />
              <GitForkIcon className="size-4 text-muted-foreground" />
              <T>Use a separate Git worktree</T>
            </label>
          </>
        )}
      </fieldset>
      {!mine && (
        <p className="text-xs leading-relaxed text-muted-foreground">
          {worker
            ? gt`The coordinator will send your request to this worker’s existing thread.`
            : isolated
              ? gt`The coordinator will request a worker on the chosen model. Its worktree starts at the last commit.`
              : gt`The coordinator will request a worker on the chosen model. The worker shares this project folder.`}
        </p>
      )}
      {mine &&
        worker &&
        !record &&
        worker.result.length + worker.description.length + 2 > maxDescription && (
          <p className="text-xs text-muted-foreground">
            <T>The notes contain an excerpt. Open the linked thread for the full result.</T>
          </p>
        )}
      {mine && linked && (
        <Button variant="outline" size="sm" onClick={() => open(linked)}>
          <ArrowUpRightIcon />
          <T>Open linked thread</T>
        </Button>
      )}
      {(operation.error || error) && (
        <p role="alert" className="text-sm text-destructive">
          {operation.error ?? error}
        </p>
      )}
      {!mine && unavailable && (
        <Button
          variant="outline"
          onClick={() => showWorkspaceDialog({ kind: "project", ref: project })}
        >
          <T>Set up coordinator</T>
        </Button>
      )}
      {confirming && (
        <p className="text-sm">
          <T>Delete this task and its notes? Linked conversations will stay in Threads.</T>
        </p>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {mine && record && actions.canEdit && (
          <Button
            size="sm"
            variant="ghost-destructive"
            className="me-auto"
            disabled={busy || stale}
            onClick={() => (confirming ? void operation.run(remove) : setConfirming(true))}
          >
            {confirming ? gt`Confirm deletion` : gt`Delete`}
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost-muted"
          disabled={busy}
          onClick={confirming ? () => setConfirming(false) : close}
        >
          <T>Cancel</T>
        </Button>
        {!confirming && actions.canEdit && (
          <>
            {mine && coordinator && (
              <Button
                size="sm"
                variant="outline"
                disabled={disabled}
                onClick={() => void operation.run(() => save(true))}
              >
                <T>Delegate…</T>
              </Button>
            )}
            <Button
              size="sm"
              disabled={disabled || (!mine && (worker ? !description.trim() : !agent.selection))}
              onClick={() => void operation.run(submit)}
            >
              {busy ? gt`Working…` : mine ? gt`Save task` : gt`Send to coordinator`}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
