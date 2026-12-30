import type { ProjectWorkerPreset } from "@t3tools/contracts/projectSpace";
import { T, useGT } from "gt-react";
import { SELECT_STYLE } from "./ModelField";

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
      {selected && (
        <div className="rounded-lg bg-muted/50 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
          <p className="wrap-anywhere">
            {selected.instanceId} · {selected.model}
          </p>
          {selected.instructions && (
            <p className="mt-1 max-h-32 overflow-auto whitespace-pre-wrap wrap-anywhere text-foreground">
              {selected.instructions}
            </p>
          )}
        </div>
      )}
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
