import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { ManagedPolicySummary } from "@t3tools/contracts/managedPolicy";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import type { WorkerModes } from "@t3tools/contracts/projectSpace";
import { isRuntimeModeAbove, type RuntimeMode } from "@t3tools/contracts/providerPolicy";
import { T, useGT, useMessages } from "gt-react";

import { resolveRuntimeModeOption, runtimeModeOptions } from "~/components/chat/runtimeModeConfig";
import { SELECT_STYLE, type ModelGroup } from "./ModelField";

export interface WorkerLimits {
  coordinator: Pick<EnvironmentThreadShell, "runtimeMode" | "interactionMode"> | null;
  policy: ManagedPolicySummary | undefined;
}

export function workerPermissions(
  limits: WorkerLimits | undefined,
  models: readonly ModelGroup[],
  model: ModelSelection | null,
) {
  const supported = models.find(({ instanceId }) => instanceId === model?.instanceId)?.snapshot
    ?.supportedRuntimeModes;
  const ceiling = limits?.coordinator?.runtimeMode;
  return runtimeModeOptions.filter(
    (mode) =>
      (!supported?.length || supported.includes(mode)) &&
      !isRuntimeModeAbove(mode, ceiling) &&
      !isRuntimeModeAbove(mode, limits?.policy?.limits?.maxRuntimeMode),
  );
}

export function workerModesAvailable(
  modes: WorkerModes,
  limits: WorkerLimits | undefined,
  models: readonly ModelGroup[],
  model: ModelSelection | null,
) {
  if (!limits) return !modes.runtimeMode && !modes.interactionMode;
  return !modes.runtimeMode || workerPermissions(limits, models, model).includes(modes.runtimeMode);
}

export function WorkerAccess({
  limits,
  models,
  model,
  modes,
  change,
}: {
  limits: WorkerLimits | undefined;
  models: readonly ModelGroup[];
  model: ModelSelection | null;
  modes: WorkerModes;
  change: (value: WorkerModes) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const available = workerModesAvailable(modes, limits, models, model);
  if (!limits)
    return available ? null : (
      <p role="alert" className="text-xs text-destructive">
        <T>Update this computer’s Yamare server before using these worker permissions.</T>
      </p>
    );
  const allowed = workerPermissions(limits, models, model);
  const inherited = limits.coordinator && allowed.at(-1);
  const label = (mode: RuntimeMode) => resolveRuntimeModeOption(mode, m).label;
  const plan = limits.coordinator?.interactionMode === "plan";
  const summaries = [
    modes.runtimeMode
      ? label(modes.runtimeMode)
      : inherited
        ? gt`Inherit · ${{ mode: label(inherited) }}`
        : gt`Inherit from coordinator`,
    ...(plan || modes.interactionMode === "plan" ? [gt`Plan`] : []),
  ];
  return (
    <div className="space-y-1.5">
      <details className="group rounded-lg border border-border">
        <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-1 rounded-lg px-2.5 py-2 text-sm focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
          <span className="font-medium">
            <T>Permissions</T>
          </span>
          <span className="flex items-center gap-1 text-xs text-muted-foreground">
            {summaries.join(" · ")}
            <span aria-hidden className="transition-transform group-open:rotate-90">
              ›
            </span>
          </span>
        </summary>
        <div className="space-y-2 px-2.5 pb-2.5">
          <select
            className={SELECT_STYLE}
            value={modes.runtimeMode ?? ""}
            aria-label={gt`Worker permissions`}
            onChange={(event) => {
              const runtimeMode = allowed.find((mode) => mode === event.target.value);
              change({ ...modes, runtimeMode });
            }}
          >
            <option value="">{gt`Inherit from coordinator`}</option>
            {!available && modes.runtimeMode && (
              <option disabled value={modes.runtimeMode}>
                {label(modes.runtimeMode)}
              </option>
            )}
            {allowed.map((mode) => (
              <option key={mode} value={mode}>
                {label(mode)}
              </option>
            ))}
          </select>
          <p className="text-xs text-muted-foreground">
            {modes.runtimeMode
              ? resolveRuntimeModeOption(modes.runtimeMode, m).description
              : gt`A worker cannot have broader permissions than its coordinator.`}
          </p>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={plan || modes.interactionMode === "plan"}
              disabled={plan}
              onChange={(event) =>
                change({ ...modes, interactionMode: event.target.checked ? "plan" : undefined })
              }
            />
            <T>Start in Plan mode</T>
          </label>
        </div>
      </details>
      {!available && (
        <p role="alert" className="text-xs text-destructive">
          <T>Choose permissions supported by this model and coordinator.</T>
        </p>
      )}
    </div>
  );
}
