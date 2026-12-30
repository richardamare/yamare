import {
  captureTask,
  untrackedWorkers,
  type WorkerCandidate,
} from "@t3tools/client-runtime/yamare/worker-tasks";
import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import { PROJECT_SPACE_MAX_TASKS } from "@t3tools/contracts/projectSpace";
import { T, useGT } from "gt-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { randomUUID } from "~/lib/utils";
import type { EditorProps } from "./TaskEditor";
import { TaskHeading } from "./TaskHeading";
import { useStatusLabels } from "./TaskList";
import { useProjectActions } from "./projectSpace";
import { useWorkspaceAction } from "./useWorkspaceAction";
import { showTaskDock } from "./workspace";

export function CaptureWorkers({
  project,
  space,
  close,
  workers,
}: EditorProps & { workers: readonly WorkerCandidate[] }) {
  const operation = useWorkspaceAction("task");
  const actions = useProjectActions(project.environmentId);
  const [base] = useState(space);
  const accept = async (chosen: readonly WorkerCandidate[]) => {
    const at = new Date().toISOString();
    const additions = chosen.map((row) => captureTask(row, randomUUID(), at));
    await actions.update(base, { ...base, tasks: [...additions, ...base.tasks] });
    close();
    showTaskDock(project, "mine");
  };
  return (
    <CaptureForm
      workers={untrackedWorkers(workers, base.tasks)}
      remaining={PROJECT_SPACE_MAX_TASKS - base.tasks.length}
      stale={space.revision !== base.revision}
      disabled={!actions.canEdit}
      busy={operation.busy}
      error={operation.error}
      close={close}
      accept={(rows) => void operation.run(() => accept(rows))}
    />
  );
}

export function CaptureForm({
  workers,
  remaining,
  stale,
  disabled,
  busy,
  error,
  close,
  accept,
}: {
  workers: readonly WorkerCandidate[];
  remaining: number;
  stale: boolean;
  disabled: boolean;
  busy: boolean;
  error: string | null;
  close: () => void;
  accept: (chosen: readonly WorkerCandidate[]) => void;
}) {
  const gt = useGT();
  const labels = useStatusLabels();
  const [selection, setSelection] = useState<ReadonlySet<ThreadId>>(
    () => new Set(workers.map((row) => row.threadId)),
  );
  const selected = workers.filter((row) => selection.has(row.threadId));
  const tooMany = selected.length > remaining;
  const all = selected.length === workers.length;
  const problem = stale
    ? gt`The project changed. Copy your edits and reopen this task.`
    : tooMany
      ? gt`Select at most ${{ count: remaining }} workers to stay within this project’s task limit.`
      : error;
  return (
    <div className="space-y-4 p-2">
      <TaskHeading title={gt`Track workers`} busy={busy} close={close} />
      <p className="text-sm leading-relaxed text-muted-foreground">
        <T>
          Save a task for each selected worker. Completed assignments appear under To Verify. This
          sends no messages and starts no new work.
        </T>
      </p>
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <Button
          size="xs"
          variant="ghost-muted"
          disabled={busy || disabled || stale}
          onClick={() => setSelection(new Set(all ? [] : workers.map((row) => row.threadId)))}
        >
          {all ? gt`Clear selection` : gt`Select all`}
        </Button>
        <span className="tabular-nums" aria-live="polite">
          {selected.length} / {workers.length}
        </span>
      </div>
      <fieldset
        disabled={busy || disabled || stale}
        className="max-h-[45dvh] min-w-0 space-y-0.5 overflow-auto"
      >
        {workers.map((worker) => (
          <label
            key={worker.threadId}
            className="flex cursor-pointer items-start gap-3 rounded-lg px-2 py-2 hover:bg-muted/70"
          >
            <input
              type="checkbox"
              className="mt-1 shrink-0"
              aria-label={worker.title}
              checked={selection.has(worker.threadId)}
              onChange={(event) => {
                const next = new Set(selection);
                if (event.target.checked) next.add(worker.threadId);
                else next.delete(worker.threadId);
                setSelection(next);
              }}
            />
            <span className="min-w-0 flex-1 wrap-anywhere">
              <span className="block text-sm font-medium">{worker.title}</span>
              <span className="text-xs text-muted-foreground">
                {[labels[worker.status], worker.model].filter(Boolean).join(" · ")}
              </span>
            </span>
          </label>
        ))}
      </fieldset>
      {problem && (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button size="sm" variant="outline" disabled={busy} onClick={close}>
          <T>Cancel</T>
        </Button>
        <Button
          size="sm"
          disabled={busy || disabled || stale || tooMany || selected.length === 0}
          onClick={() => accept(selected)}
        >
          {busy ? gt`Working…` : gt`Save to My tasks`}
        </Button>
      </div>
    </div>
  );
}
