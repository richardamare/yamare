import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import { T, useGT } from "gt-react";
import { useState } from "react";

import type { ProviderInstanceEntry } from "~/providerInstances";
import { useProjectModels } from "./projectSpace";
import type { ScopedProjectRef } from "@t3tools/contracts/environment";

export const SELECT_STYLE =
  "h-8 w-full truncate rounded-lg border border-input bg-background px-2 text-sm text-foreground shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50 disabled:opacity-60";

const modelKey = ({ instanceId, model }: ModelSelection) => JSON.stringify([instanceId, model]);

export function useModelChoice(
  ref: ScopedProjectRef,
  suggested?: ModelSelection | null,
  initial?: ModelSelection,
) {
  const { entries, defaultModel } = useProjectModels(ref.environmentId, ref.projectId);
  const [picked, setPicked] = useState<ModelSelection | null>(initial ?? null);
  const choices = entries.flatMap((entry) =>
    entry.models.map(({ slug }) => ({ instanceId: entry.instanceId, model: slug })),
  );
  const selection =
    (picked ? [picked] : [suggested, defaultModel, choices[0]]).find(
      (item) => item && choices.some((option) => modelKey(option) === modelKey(item)),
    ) ?? null;
  return { entries, selection, setPicked, picked: picked !== null };
}

export type ModelGroup = Pick<ProviderInstanceEntry, "instanceId" | "displayName"> & {
  readonly models: ReadonlyArray<Pick<ProviderInstanceEntry["models"][number], "name" | "slug">>;
};

export function ModelField({
  entries,
  selection,
  setPicked,
  label,
}: {
  entries: readonly ModelGroup[];
  selection: ModelSelection | null;
  setPicked: (value: ModelSelection) => void;
  label: string;
}) {
  const gt = useGT();
  return (
    <label className="grid min-w-0 gap-1.5 text-sm font-medium">
      {label}
      <select
        aria-label={label}
        className={SELECT_STYLE}
        value={selection ? modelKey(selection) : ""}
        disabled={entries.every((entry) => !entry.models.length)}
        onChange={(event) => {
          for (const entry of entries) {
            for (const model of entry.models) {
              const value = { instanceId: entry.instanceId, model: model.slug };
              if (modelKey(value) === event.target.value) setPicked(value);
            }
          }
        }}
      >
        {!selection && (
          <option value="">
            {entries.some((entry) => entry.models.length)
              ? gt`Choose another model`
              : gt`No agent is ready`}
          </option>
        )}
        {entries.map((entry) => (
          <optgroup key={entry.instanceId} label={entry.displayName}>
            {entry.models.map(({ slug, name }) => (
              <option key={slug} value={modelKey({ instanceId: entry.instanceId, model: slug })}>
                {entry.displayName} · {name}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      {!selection && entries.every((entry) => !entry.models.length) && (
        <span className="text-xs font-normal text-muted-foreground">
          <T>Connect an agent in Settings to start a conversation.</T>
        </span>
      )}
    </label>
  );
}
