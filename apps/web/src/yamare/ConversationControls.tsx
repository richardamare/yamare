import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { ScopedProjectRef } from "@t3tools/contracts/environment";
import { isRuntimeModeAbove, type RuntimeMode } from "@t3tools/contracts/providerPolicy";
import { DEFAULT_SERVER_SETTINGS } from "@t3tools/contracts/settings";
import { resolveProjectSettings } from "@t3tools/shared/projectSettings";
import { T, useGT, useMessages } from "gt-react";
import { ArrowUpRightIcon } from "lucide-react";
import { useState } from "react";

import {
  resolveRuntimeModeOption,
  resolveRuntimeModeOptions,
  runtimeModeOptions,
} from "~/components/chat/runtimeModeConfig";
import { Button } from "~/components/ui/button";
import { useComposerDraftStore } from "~/composerDraftStore";
import { useProject, useServerConfigs } from "~/state/entities";
import { useManagedPolicy } from "~/state/managedPolicy";
import { runtimeModeLimitsTarget, useProviderRuntimeModeLimits } from "~/state/runtimeModeLimits";
import { requestAgentPicker } from "./compactComposer";
import { modelLabel, SELECT_STYLE, type ModelGroup, type useModelChoice } from "./ModelField";
import { useProjectActions } from "./projectSpace";
import { revealWorkspaceChat, showWorkspaceDialog } from "./workspace";
import {
  canApplyRolePermissions,
  useApplyRolePermissions,
  usePendingSettings,
} from "./roleSettings";

export function useConversationAccess(
  ref: ScopedProjectRef,
  model: ReturnType<typeof useModelChoice>,
  suggested?: RuntimeMode,
) {
  const project = useProject(ref);
  const settings = useServerConfigs().get(ref.environmentId)?.settings ?? DEFAULT_SERVER_SETTINGS;
  const policy = useManagedPolicy(ref.environmentId);
  const m = useMessages();
  const limits = useProviderRuntimeModeLimits(
    runtimeModeLimitsTarget(
      ref.environmentId,
      model.selection?.instanceId,
      project?.workspaceRoot ?? null,
    ),
  );
  const preferred =
    suggested ??
    resolveProjectSettings(settings, ref.projectId, project ?? undefined).settings
      .defaultRuntimeMode;
  const [picked, setPicked] = useState<RuntimeMode | null>(null);
  const supported = model.entries.find((entry) => entry.instanceId === model.selection?.instanceId)
    ?.snapshot.supportedRuntimeModes;
  const modes = resolveRuntimeModeOptions(
    runtimeModeOptions.filter((mode) => !supported?.length || supported.includes(mode)),
    policy,
    m,
    limits,
  );
  const allowed = modes.filter(({ disabledReason }) => !disabledReason);
  const choice =
    picked ?? allowed.filter(({ mode }) => !isRuntimeModeAbove(mode, preferred)).at(-1)?.mode;
  const selected = allowed.find(({ mode }) => mode === choice);
  return { modes, selected, picked, setPicked };
}

export function ConversationAccess({
  access,
}: {
  access: ReturnType<typeof useConversationAccess>;
}) {
  const gt = useGT();
  return (
    <label className="grid gap-1.5 text-sm font-medium">
      <T>Permissions</T>
      <select
        aria-label={gt`Permissions`}
        className={SELECT_STYLE}
        value={access.selected?.mode ?? ""}
        onChange={(event) => {
          const choice = access.modes.find(({ mode }) => mode === event.target.value);
          if (choice && !choice.disabledReason) access.setPicked(choice.mode);
        }}
      >
        {!access.selected && <option value="" disabled>{gt`Choose permissions`}</option>}
        {access.modes.map(({ label, mode, disabledReason }) => (
          <option value={mode} disabled={!!disabledReason} key={mode}>
            {disabledReason ? [label, disabledReason].join(" · ") : label}
          </option>
        ))}
      </select>
      <span className="text-xs font-normal text-muted-foreground">
        {access.selected?.description ??
          access.modes.find((item) => item.disabledReason)?.disabledReason}
      </span>
    </label>
  );
}

export function ConversationSettings({
  thread,
  entries,
  canOpen = false,
}: {
  thread: EnvironmentThreadShell;
  entries: readonly ModelGroup[];
  canOpen?: boolean;
}) {
  const m = useMessages();
  const gt = useGT();
  const { go } = useProjectActions(thread.environmentId);
  const ref = scopeThreadRef(thread.environmentId, thread.id);
  const pendingMode = useComposerDraftStore((store) => store.getComposerDraft(ref)?.runtimeMode);
  const pending = usePendingSettings(thread);
  const apply = useApplyRolePermissions();
  const [applying, setApplying] = useState(false);
  const option = resolveRuntimeModeOption(thread.runtimeMode, m);
  const Icon = option.icon;
  const open = () => {
    showWorkspaceDialog(null);
    revealWorkspaceChat(() => void go(thread.id).then(() => requestAgentPicker(ref)));
  };
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/50 px-3 py-2">
      <div className="min-w-0 text-sm wrap-anywhere">
        <div className="font-medium">{modelLabel(entries, thread.modelSelection)}</div>
        <div className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
          <Icon className="size-3.5" aria-hidden />
          {option.label}
          {thread.interactionMode === "plan" && (
            <span>
              {" "}
              · <T>Plan</T>
            </span>
          )}
        </div>
      </div>
      {canOpen && (
        <Button variant="outline" type="button" size="xs" onClick={open}>
          <T>Change in chat</T>
          <ArrowUpRightIcon />
        </Button>
      )}
      {pending && (
        <div
          className="flex w-full flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground"
          role="status"
        >
          {pendingMode && pendingMode !== thread.runtimeMode ? (
            <>
              <span>{gt`Pending permissions · ${{ mode: resolveRuntimeModeOption(pendingMode, m).label }}`}</span>
              {canOpen && (
                <Button
                  variant="outline"
                  type="button"
                  size="xs"
                  disabled={applying || !canApplyRolePermissions(thread)}
                  onClick={() => {
                    setApplying(true);
                    void apply(ref, pendingMode).finally(() => setApplying(false));
                  }}
                >
                  <T>Apply permissions</T>
                </Button>
              )}
            </>
          ) : (
            <T>Pending chat settings. Finish the change in the conversation before delegating.</T>
          )}
        </div>
      )}
    </div>
  );
}
