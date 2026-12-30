import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { isThreadRunWorking } from "@t3tools/client-runtime/state/thread-inbox";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { RuntimeMode } from "@t3tools/contracts/providerPolicy";

import { type ComposerThreadDraftState, useComposerDraftStore } from "~/composerDraftStore";
import { readThreadShell } from "~/state/entities";
import { threadEnvironment } from "~/state/threads";
import { useOrchestrationCommand } from "~/state/use-orchestration-command";

type Settings = Pick<EnvironmentThreadShell, "runtimeMode" | "modelSelection" | "interactionMode">;
type Draft = Pick<
  ComposerThreadDraftState,
  | "runtimeMode"
  | "interactionMode"
  | "modelSelectionExplicit"
  | "activeProvider"
  | "modelSelectionByProvider"
>;

/** A send from the task panel bypasses the composer. Never silently send with older settings. */
export function hasUnsavedSettings(saved: Settings, draft: Draft | null) {
  if (!draft) return false;
  const model =
    draft.modelSelectionExplicit && draft.activeProvider
      ? draft.modelSelectionByProvider[draft.activeProvider]
      : null;
  return !!(
    (draft.runtimeMode && draft.runtimeMode !== saved.runtimeMode) ||
    (draft.interactionMode && draft.interactionMode !== saved.interactionMode) ||
    (model &&
      (model.instanceId !== saved.modelSelection.instanceId ||
        model.model !== saved.modelSelection.model))
  );
}

export function hasPendingSettings(shell: EnvironmentThreadShell) {
  return hasUnsavedSettings(
    shell,
    useComposerDraftStore
      .getState()
      .getComposerDraft(scopeThreadRef(shell.environmentId, shell.id)),
  );
}

export function usePendingSettings(shell: EnvironmentThreadShell | null) {
  return useComposerDraftStore(
    (state) =>
      !!shell &&
      hasUnsavedSettings(
        shell,
        state.getComposerDraft(scopeThreadRef(shell.environmentId, shell.id)),
      ),
  );
}

export function canApplyRolePermissions(thread: EnvironmentThreadShell) {
  return (
    !thread.archivedAt &&
    !thread.hasPendingApprovals &&
    !thread.hasPendingUserInput &&
    !thread.pendingSubagentRequest &&
    !isThreadRunWorking(thread)
  );
}

const writes = new Map<string, Promise<void>>();

/** Serialize rapid changes on the same thread. A response must never clear a newer draft. */
export async function writeRolePermissions(
  target: ScopedThreadRef,
  mode: RuntimeMode,
  apply: () => Promise<boolean>,
) {
  const key = scopedThreadKey(target);
  const pending = writes.get(key);
  const update = async () => {
    if (useComposerDraftStore.getState().getComposerDraft(target)?.runtimeMode !== mode) return;
    if (!(await apply())) return;
    const store = useComposerDraftStore.getState();
    if (store.getComposerDraft(target)?.runtimeMode === mode) store.setRuntimeMode(target, null);
  };
  const write = pending ? pending.then(update, update) : update();
  writes.set(key, write);
  try {
    await write;
  } finally {
    if (writes.get(key) === write) writes.delete(key);
  }
}

/** Bots and coordinators also receive turns outside their composer. Commit an idle role's
 * explicit permission choice immediately, without sending a message. */
export function useApplyRolePermissions() {
  const change = useOrchestrationCommand(threadEnvironment.setRuntimeMode, {
    label: "change role permissions",
  });
  return (target: ScopedThreadRef, mode: RuntimeMode) =>
    writeRolePermissions(target, mode, async () => {
      const shell = readThreadShell(target);
      if (!shell || !canApplyRolePermissions(shell)) return false;
      const result = await change({
        environmentId: target.environmentId,
        input: {
          threadId: target.threadId,
          runtimeMode: mode,
          createdAt: new Date().toISOString(),
        },
      });
      return result._tag === "Success";
    });
}
