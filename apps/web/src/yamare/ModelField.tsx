import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import { T, useGT } from "gt-react";
import { useState } from "react";

import type { ProviderInstanceEntry } from "~/providerInstances";
import { useProjectModels } from "./projectSpace";
import type { ScopedProjectRef } from "@t3tools/contracts/environment";

export const SELECT_STYLE =
  "h-8 w-full truncate rounded-lg border border-input bg-background px-2 text-sm text-foreground shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50 disabled:opacity-60";

const modelKey = ({ instanceId, model }: ModelSelection) => JSON.stringify([instanceId, model]);

export function availableModel(
  entries: readonly ModelGroup[],
  selection: ModelSelection | null | undefined,
) {
  return selection &&
    entries.some(
      (entry) =>
        entry.instanceId === selection.instanceId &&
        entry.models.some(({ slug }) => slug === selection.model),
    )
    ? selection
    : null;
}

function formatModelLabel(provider: string, name: string) {
  return name.startsWith(provider + " ") ? name : `${provider} · ${name}`;
}
export function modelLabel(entries: readonly ModelGroup[], selection: ModelSelection) {
  const entry = entries.find((item) => item.instanceId === selection.instanceId);
  const provider = entry?.displayName ?? selection.instanceId;
  const name = entry?.models.find(({ slug }) => selection.model === slug)?.name ?? selection.model;
  return formatModelLabel(provider, name);
}

// An explicit pick, a saved preset and the coordinator all name a particular account.
// Losing the account must never silently select the first remaining provider.
export function resolveRoleModel(
  entries: readonly ModelGroup[],
  preferred: ModelSelection | null | undefined,
  projectDefault: ModelSelection | null | undefined,
) {
  if (preferred !== undefined) {
    const option = availableModel(entries, preferred);
    // A coordinator's provider-specific options belong to that thread alone.
    return option ? { instanceId: option.instanceId, model: option.model } : null;
  }
  const first = entries.find((entry) => entry.models.length);
  const model = first?.models[0];
  return (
    availableModel(entries, projectDefault) ??
    (first && model ? { instanceId: first.instanceId, model: model.slug } : null)
  );
}

export function useModelChoice(
  ref: ScopedProjectRef,
  suggested?: ModelSelection | null,
  initial?: ModelSelection,
) {
  const { entries, defaultModel, modesEnabled, policy } = useProjectModels(
    ref.environmentId,
    ref.projectId,
  );
  const [picked, setPicked] = useState<ModelSelection | null>(initial ?? null);
  const preferred = picked ?? suggested;
  const selection = resolveRoleModel(entries, preferred, defaultModel);
  return {
    entries,
    selection,
    setPicked,
    picked: picked !== null,
    modesEnabled,
    policy,
    unavailable: selection ? null : preferred,
  };
}

export type ModelGroup = Pick<ProviderInstanceEntry, "instanceId" | "displayName"> & {
  readonly snapshot?: Pick<ProviderInstanceEntry["snapshot"], "supportedRuntimeModes">;
  readonly models: ReadonlyArray<Pick<ProviderInstanceEntry["models"][number], "name" | "slug">>;
};

export function ModelField({
  entries,
  selection,
  setPicked,
  label,
  unavailable,
}: {
  entries: readonly ModelGroup[];
  selection: ModelSelection | null;
  setPicked: (value: ModelSelection) => void;
  label: string;
  unavailable?: ModelSelection | null | undefined;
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
                {formatModelLabel(entry.displayName, name)}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      {unavailable && !selection && (
        <span className="text-xs font-normal text-muted-foreground wrap-anywhere">
          {gt`${{ model: modelLabel(entries, unavailable) }} is unavailable. Reconnect it or choose another model.`}
        </span>
      )}
      {!selection && entries.every((entry) => !entry.models.length) && (
        <span className="text-xs font-normal text-muted-foreground">
          <T>Connect an agent in Settings to start a conversation.</T>
        </span>
      )}
    </label>
  );
}
