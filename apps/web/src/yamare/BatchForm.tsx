import {
  batchBrief,
  canDelegateTogether,
  workerModes,
  type BatchAssignment,
} from "@t3tools/client-runtime/yamare/worker-tasks";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import {
  PROJECT_SPACE_TASK_DESCRIPTION_MAX_CHARS,
  PROJECT_SPACE_TITLE_MAX_CHARS,
  type ProjectSpaceTask,
  type ProjectWorkerPreset,
  type WorkerModes,
} from "@t3tools/contracts/projectSpace";
import { T, useGT } from "gt-react";
import { GitForkIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Textarea } from "~/components/ui/textarea";
import { WorkerAccess, workerModesAvailable, type WorkerLimits } from "./WorkerAccess";
import { availableModel, ModelField, type ModelGroup } from "./ModelField";
import { WorkerPresetPicker, assignmentText } from "./WorkerPresetPicker";
import { TaskHeading } from "./TaskHeading";

interface Draft {
  modes: WorkerModes;
  checked: boolean;
  preset?: ProjectWorkerPreset | undefined;
  title: string;
  description: string;
  model: ModelSelection | null;
  isolated: boolean;
}

export function BatchForm({
  entries,
  messageId,
  models,
  suggested,
  presets,
  limits,
  busy,
  disabled,
  close,
  notice,
  send,
}: {
  entries: readonly ProjectSpaceTask[];
  messageId: string;
  models: readonly ModelGroup[];
  suggested: ModelSelection | null;
  presets?: readonly ProjectWorkerPreset[] | undefined;
  limits?: WorkerLimits | undefined;
  busy: boolean;
  disabled: boolean;
  close: () => void;
  notice: ReactNode;
  send: (selected: readonly { task: ProjectSpaceTask; assignment: BatchAssignment }[]) => void;
}) {
  const gt = useGT();
  const [drafts, setDrafts] = useState<ReadonlyMap<string, Draft>>(new Map());
  const candidates = entries.filter(canDelegateTogether);
  const available = (model: ModelSelection | null) => availableModel(models, model);
  const selected = candidates.filter((task) => drafts.get(task.id)?.checked);
  const ready = selected.flatMap((task) => {
    const draft = drafts.get(task.id);
    if (!draft?.title.trim()) return [];
    const model = available(draft.model);
    if (!model || !workerModesAvailable(draft.modes, limits, models, model)) return [];
    const assignment: BatchAssignment = {
      ...workerModes(draft.modes),
      title: draft.title.trim(),
      description: assignmentText(draft.title, draft.description, draft.preset),
      instanceId: model.instanceId,
      model: model.model,
      isolation: draft.isolated ? "worktree" : "shared",
    };
    return [{ task, assignment }];
  });
  const tooLong =
    batchBrief(
      messageId,
      ready.map(({ assignment }) => assignment),
    ).length > 24_000;
  const blocked = disabled || busy || tooLong || !ready.length || ready.length !== selected.length;
  return (
    <div className="space-y-3 p-2">
      <TaskHeading title={gt`Delegate tasks`} busy={busy} close={close} />
      <p className="text-sm leading-relaxed text-muted-foreground">
        <T>
          Choose independent tasks. The coordinator will ask one worker per task to start in
          parallel. Review each title and brief before sending. Edits here leave your saved notes
          unchanged.
        </T>
      </p>
      <fieldset disabled={busy} className="min-w-0 space-y-1">
        {candidates.map((task) => {
          const draft = drafts.get(task.id) ?? {
            modes: {},
            checked: false,
            title: task.title,
            description: "",
            model: suggested,
            isolated: true,
          };
          const change = (patch: Partial<Draft>) =>
            setDrafts((old) => new Map(old).set(task.id, { ...draft, ...patch }));
          return (
            <div
              key={task.id}
              className={
                draft.checked
                  ? "rounded-xl border bg-muted/20"
                  : "rounded-xl border border-transparent hover:bg-muted/60"
              }
            >
              <label className="flex cursor-pointer items-start gap-2 p-2.5 text-sm font-medium">
                <input
                  type="checkbox"
                  className="mt-1 shrink-0"
                  checked={draft.checked}
                  onChange={(event) => change({ checked: event.target.checked })}
                />
                <span className="min-w-0 wrap-anywhere">{task.title}</span>
              </label>
              {draft.checked && (
                <fieldset aria-label={task.title} className="min-w-0 space-y-3 px-3 pb-3">
                  <label className="grid gap-1.5 text-sm font-medium">
                    <T>Task title</T>
                    <Input
                      value={draft.title}
                      maxLength={PROJECT_SPACE_TITLE_MAX_CHARS}
                      onChange={(event) => change({ title: event.target.value })}
                    />
                  </label>
                  <label className="grid gap-1.5 text-sm font-medium">
                    <T>Instructions for the worker</T>
                    <Textarea
                      value={draft.description}
                      rows={3}
                      placeholder={gt`Include constraints, what to verify and what to return…`}
                      maxLength={PROJECT_SPACE_TASK_DESCRIPTION_MAX_CHARS}
                      onChange={(event) => change({ description: event.target.value })}
                    />
                  </label>
                  {task.description && !draft.description && (
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() => change({ description: task.description })}
                    >
                      <T>Include task notes</T>
                    </Button>
                  )}
                  <WorkerPresetPicker
                    presets={presets}
                    selected={draft.preset}
                    pick={(preset) =>
                      change({
                        preset,
                        modes: workerModes(preset),
                        model: preset ?? suggested,
                        isolated: preset?.isolation !== "shared",
                      })
                    }
                  />
                  <ModelField
                    entries={models}
                    selection={available(draft.model)}
                    unavailable={draft.model}
                    label={gt`Worker model`}
                    setPicked={(model) => change({ model })}
                  />
                  <WorkerAccess
                    limits={limits}
                    models={models}
                    model={available(draft.model)}
                    modes={draft.modes}
                    change={(modes) => change({ modes })}
                  />
                  <label className="flex cursor-pointer items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={draft.isolated}
                      onChange={(event) => change({ isolated: event.target.checked })}
                    />
                    <GitForkIcon className="size-4 shrink-0 text-muted-foreground" />
                    <T>Use a separate Git worktree</T>
                  </label>
                </fieldset>
              )}
            </div>
          );
        })}
      </fieldset>
      {selected.length > 0 && (
        <p className="text-xs leading-relaxed text-muted-foreground">
          <T>
            Separate worktrees start at the last commit. Workers in a shared folder can change the
            same files.
          </T>
        </p>
      )}
      {tooLong && (
        <p role="alert" className="text-sm text-destructive">
          <T>Shorten the message or select fewer tasks.</T>
        </p>
      )}
      {notice}
      <div className="sticky bottom-0 flex flex-wrap justify-end gap-2 border-t bg-background py-2">
        <Button size="sm" variant="ghost-muted" disabled={busy} onClick={close}>
          <T>Cancel</T>
        </Button>
        <Button size="sm" disabled={blocked} onClick={() => send(ready)}>
          {busy ? gt`Working…` : gt`Send to coordinator`}
          {selected.length > 0 && <span className="tabular-nums">({selected.length})</span>}
        </Button>
      </div>
    </div>
  );
}
