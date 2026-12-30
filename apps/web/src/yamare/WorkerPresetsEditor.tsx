import {
  PROJECT_SPACE_ASSISTANT_INSTRUCTIONS_MAX_CHARS,
  PROJECT_SPACE_MAX_WORKER_PRESETS,
  type ProjectWorkerPreset,
} from "@t3tools/contracts/projectSpace";
import { T, useGT } from "gt-react";
import { GitForkIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import {
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogTitle,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Textarea } from "~/components/ui/textarea";
import { randomUUID } from "~/lib/utils";
import { EditorDialog } from "./EditorDialog";
import { ModelField, SELECT_STYLE, useModelChoice } from "./ModelField";
import { useProjectActions } from "./projectSpace";
import { RoleStarters } from "./RoleStarters";
import type { EditorProps } from "./WorkspaceDialog";

export function WorkerPresetsEditor({
  project,
  space,
  title,
  operation,
  problem,
  close,
}: EditorProps) {
  const gt = useGT();
  const actions = useProjectActions(project.environmentId);
  const [base] = useState(space);
  const presets = base.workerPresets ?? [];
  const [preset, setPreset] = useState<ProjectWorkerPreset | undefined>(presets[0]);
  const [name, setName] = useState(preset?.name ?? "");
  const [instructions, setInstructions] = useState(preset?.instructions ?? "");
  const [isolated, setIsolated] = useState(preset?.isolation !== "shared");
  const [confirming, setConfirming] = useState(false);
  const model = useModelChoice(project, undefined, preset);
  const changed =
    name !== (preset?.name ?? "") ||
    instructions !== (preset?.instructions ?? "") ||
    isolated !== (preset?.isolation !== "shared") ||
    (model.picked &&
      !!model.selection &&
      (model.selection.instanceId !== preset?.instanceId ||
        model.selection.model !== preset?.model));
  const select = (next: ProjectWorkerPreset | undefined) => {
    setPreset(next);
    setName(next?.name ?? "");
    setInstructions(next?.instructions ?? "");
    setIsolated(next?.isolation !== "shared");
    model.setPicked(next ?? null);
    setConfirming(false);
  };
  const error =
    base.revision !== space.revision
      ? gt`This project changed while you were editing. Copy your changes and reopen it to see the latest version.`
      : !preset && presets.length >= PROJECT_SPACE_MAX_WORKER_PRESETS
        ? gt`Remove a preset before adding another.`
        : presets.some(
              (item) =>
                item.id !== preset?.id && item.name.toLowerCase() === name.trim().toLowerCase(),
            )
          ? gt`Choose a different preset name.`
          : null;
  const disabled =
    !actions.canEdit || operation.busy || !!problem || base.revision !== space.revision;
  const update = async (next: readonly ProjectWorkerPreset[]) => {
    await actions.update(base, { ...base, workerPresets: next });
    close();
  };
  const save = async () => {
    if (!model.selection || disabled || error || !name.trim()) return;
    const value: ProjectWorkerPreset = {
      id: preset?.id ?? randomUUID(),
      name: name.trim(),
      instructions: instructions.trim(),
      instanceId: model.selection.instanceId,
      model: model.selection.model,
      isolation: isolated ? "worktree" : "shared",
    };
    await update(
      preset ? presets.map((item) => (item.id === preset.id ? value : item)) : [...presets, value],
    );
  };
  return (
    <EditorDialog busy={operation.busy} dirty={changed} close={close}>
      <DialogHeader>
        <DialogTitle>
          <T>Worker presets</T>
        </DialogTitle>
        <DialogDescription>
          {gt`Save a setup for new workers in ${{ project: title }}. Each assignment starts a fresh conversation. The coordinator and the worker see the instructions you include.`}
        </DialogDescription>
      </DialogHeader>
      <DialogPanel>
        {problem}
        <fieldset disabled={disabled || confirming} className="space-y-4">
          {!!presets.length && (
            <div className="flex items-center gap-2">
              <select
                className={SELECT_STYLE}
                disabled={changed}
                aria-label={gt`Worker preset`}
                value={preset?.id ?? ""}
                onChange={(event) => select(presets.find((item) => item.id === event.target.value))}
              >
                {presets.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
                <option value="">{gt`New preset`}</option>
              </select>
              {changed && (
                <Button size="sm" variant="outline" onClick={() => select(preset)}>
                  <T>Reset</T>
                </Button>
              )}
            </div>
          )}
          <label className="grid gap-1.5 text-sm font-medium">
            <T>Preset name</T>
            <Input value={name} onChange={(event) => setName(event.target.value)} maxLength={100} />
          </label>
          {!preset && !instructions.trim() && (
            <RoleStarters
              choose={(label, role, separate) => {
                if (!name.trim()) setName(label);
                setInstructions(role);
                setIsolated(separate);
              }}
            />
          )}
          <label className="grid gap-1.5 text-sm font-medium">
            <T>Instructions for the worker</T>
            <Textarea
              rows={4}
              maxLength={PROJECT_SPACE_ASSISTANT_INSTRUCTIONS_MAX_CHARS}
              value={instructions}
              onChange={(event) => setInstructions(event.target.value)}
            />
          </label>
          <ModelField {...model} label={gt`Worker model`} />
          {preset && !model.selection && (
            <p className="text-xs text-muted-foreground wrap-anywhere">
              {preset.instanceId} · {preset.model}
            </p>
          )}
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={isolated}
              onChange={(event) => setIsolated(event.target.checked)}
            />
            <GitForkIcon className="size-4 shrink-0 text-muted-foreground" />
            <T>Use a separate Git worktree</T>
          </label>
        </fieldset>
        {(error || operation.error) && (
          <p role="alert" className="mt-3 text-sm text-destructive">
            {error ?? operation.error}
          </p>
        )}
      </DialogPanel>
      <DialogFooter>
        {preset && (
          <Button
            variant="ghost-destructive"
            className="me-auto"
            disabled={disabled}
            onClick={() =>
              confirming
                ? void operation.run(() => update(presets.filter((item) => item.id !== preset.id)))
                : setConfirming(true)
            }
          >
            {confirming ? gt`Confirm removal` : gt`Remove preset`}
          </Button>
        )}
        <Button
          variant="ghost-muted"
          disabled={operation.busy}
          onClick={confirming ? () => setConfirming(false) : close}
        >
          <T>Cancel</T>
        </Button>
        {!confirming && (
          <Button
            disabled={disabled || !model.selection || !name.trim() || !!error}
            onClick={() => void operation.run(save)}
          >
            <T>Save preset</T>
          </Button>
        )}
      </DialogFooter>
    </EditorDialog>
  );
}
