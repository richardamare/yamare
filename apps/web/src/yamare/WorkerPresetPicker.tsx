import type { ProjectSpaceAssistant, ProjectWorkerPreset } from "@t3tools/contracts/projectSpace";
import { T, useGT } from "gt-react";
import { SELECT_STYLE } from "./ModelField";
import type { AssignmentChoice } from "./workspace";

function PresetInstructions({ preset }: { preset: ProjectWorkerPreset | undefined }) {
  if (!preset?.instructions.trim()) return null;
  return (
    <details open className="rounded-lg bg-muted/50 px-3 py-2 text-xs leading-relaxed">
      <summary className="cursor-pointer text-muted-foreground">
        <T>Preset instructions</T>
      </summary>
      <p className="mt-1 max-h-32 overflow-auto whitespace-pre-wrap wrap-anywhere">
        {preset.instructions}
      </p>
    </details>
  );
}

/** A bot and a preset may share a display name. Choose one destination, always by stable ID. */
export function AssigneeField({
  assistants,
  presets,
  choice,
  choose,
}: {
  assistants: readonly ProjectSpaceAssistant[];
  presets: readonly ProjectWorkerPreset[] | undefined;
  choice: AssignmentChoice | undefined;
  choose: (value: AssignmentChoice | undefined) => void;
}) {
  const gt = useGT();
  if (!assistants.length && !presets?.length) return null;
  const value =
    choice?.kind === "bot" ? `bot:${choice.threadId}` : choice ? `preset:${choice.id}` : "";
  return (
    <div className="space-y-2">
      <label className="grid min-w-0 gap-1.5 text-sm font-medium">
        <T>Assign to</T>
        <select
          aria-label={gt`Assign to`}
          className={SELECT_STYLE}
          value={value}
          onChange={(event) => {
            const target = event.target.value;
            const bot = assistants.find((item) => `bot:${item.threadId}` === target);
            const preset = presets?.find((item) => `preset:${item.id}` === target);
            if (bot) choose({ kind: "bot", threadId: bot.threadId });
            else if (preset) choose({ kind: "preset", id: preset.id });
            else if (!target) choose(undefined);
          }}
        >
          <optgroup label={gt`Fresh conversation`}>
            <option value="">{gt`New worker`}</option>
            {presets?.map(({ id, name }) => (
              <option key={id} value={`preset:${id}`}>{gt`Worker · ${{ name }}`}</option>
            ))}
          </optgroup>
          {!!assistants.length && (
            <optgroup label={gt`Existing conversation`}>
              {assistants.map(({ threadId, name }) => (
                <option key={threadId} value={`bot:${threadId}`}>{gt`Bot · ${{ name }}`}</option>
              ))}
            </optgroup>
          )}
        </select>
      </label>
      <p className="text-xs text-muted-foreground">
        {choice?.kind === "bot"
          ? gt`Continues this bot’s conversation with its history and permissions.`
          : gt`Starts a fresh conversation with the shared project brief.`}
      </p>
      {choice?.kind === "preset" && (
        <PresetInstructions preset={presets?.find(({ id }) => id === choice.id)} />
      )}
    </div>
  );
}

export function WorkerPresetPicker({
  presets,
  selected,
  pick,
}: {
  presets: readonly ProjectWorkerPreset[] | undefined;
  selected: ProjectWorkerPreset | undefined;
  pick: (preset: ProjectWorkerPreset | undefined) => void;
}) {
  const gt = useGT();
  if (!presets?.length) return null;
  return (
    <div className="space-y-2">
      <label className="grid min-w-0 gap-1.5 text-sm font-medium">
        <T>Worker preset</T>
        <select
          className={SELECT_STYLE}
          aria-label={gt`Worker preset`}
          value={selected?.id ?? ""}
          onChange={(event) => pick(presets.find((preset) => preset.id === event.target.value))}
        >
          <option value="">{gt`No preset`}</option>
          {presets.map((preset) => (
            <option value={preset.id} key={preset.id}>
              {preset.name}
            </option>
          ))}
        </select>
      </label>
      <PresetInstructions preset={selected} />
    </div>
  );
}

export function assignmentText(
  title: string,
  brief: string,
  preset: ProjectWorkerPreset | undefined,
) {
  if (!preset?.instructions.trim()) return brief.trim();
  return [preset.instructions.trim(), brief.trim() || title.trim()].join("\n\n");
}
