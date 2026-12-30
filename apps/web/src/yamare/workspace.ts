import { scopedProjectKey } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedProjectRef } from "@t3tools/contracts/environment";
import type { ProjectSpace } from "@t3tools/contracts/projectSpace";
import * as Schema from "effect/Schema";
import { create } from "zustand";

import type { TaskIntent } from "./TaskEditor";
import { requestConfirmDialog } from "~/confirmDialog";
import { readLocalStorageValue, writeLocalStorageValue } from "~/hooks/useLocalStorage";

export type WorkspaceDialog =
  | { kind: "new"; environmentId: EnvironmentId }
  | { kind: "project" | "open" | "presets"; ref: ScopedProjectRef }
  | { kind: "bot"; ref: ScopedProjectRef; threadId?: ThreadId };

export type TaskTab = "mine" | "workers";
export type TaskDockState = {
  ref: ScopedProjectRef;
  tab: TaskTab;
  editor?: { id: number; intent: TaskIntent; initial: ProjectSpace };
};

interface WorkspaceState {
  dialog: WorkspaceDialog | null;
  dock: TaskDockState | null;
  discardQuestion: string | null;
  saving: boolean;
}

// Keep dialogs out of persisted UI state. A restart must never replay a send or folder choice.
export const useWorkspace = create<WorkspaceState>(() => ({
  dialog: null,
  dock: null,
  discardQuestion: null,
  saving: false,
}));

export function showWorkspaceDialog(dialog: WorkspaceDialog | null) {
  useWorkspace.setState({ dialog });
}

const dockPreference = Schema.Literals(["workers", "mine", "closed"]);
const preferenceKey = "yamare:task-dock:v1";

export function restoreTaskDock(ref: ScopedProjectRef) {
  const tab = readLocalStorageValue(preferenceKey, "workers", dockPreference);
  if (
    !useWorkspace.getState().dock &&
    tab !== "closed" &&
    window.matchMedia("(min-width: 64rem)").matches
  ) {
    useWorkspace.setState({ dock: { ref, tab } });
  }
}

function applyDock(dock: TaskDockState | null) {
  useWorkspace.setState({ dock, discardQuestion: null, saving: false });
  writeLocalStorageValue(preferenceKey, dock?.tab ?? "closed", "workers", dockPreference);
}

// A project change can come from the sidebar, history or a deep link while a
// task is open. Keep the form mounted until the owner agrees to discard it.
let editorId = 0;
let confirming = false;
function requestDock(next: TaskDockState | null, after?: () => void) {
  const { dock, discardQuestion, saving } = useWorkspace.getState();
  if (saving || confirming) return;
  function proceed() {
    applyDock(next);
    after?.();
  }
  if (!discardQuestion) {
    proceed();
    return;
  }
  const decision = requestConfirmDialog(discardQuestion, { variant: "destructive" }, window);
  if (!decision) return;
  confirming = true;
  void decision.then((accepted) => {
    confirming = false;
    const current = useWorkspace.getState();
    if (accepted && !current.saving && current.dock === dock) proceed();
  });
}

export function showTaskDock(ref: ScopedProjectRef | null, tab: TaskTab = "workers") {
  requestDock(ref && { ref, tab });
}

export function followProjectTasks(ref: ScopedProjectRef) {
  const { dock } = useWorkspace.getState();
  if (dock && scopedProjectKey(dock.ref) !== scopedProjectKey(ref)) showTaskDock(ref, dock.tab);
}

export function startDelegation(ref: ScopedProjectRef, initial: ProjectSpace) {
  if (initial.projectId !== ref.projectId || !initial.coordinatorThreadId) return;
  requestDock({
    ref,
    tab: "workers",
    editor: { id: ++editorId, intent: { kind: "workers" }, initial },
  });
}

export function setTaskEditor(
  owner: TaskDockState,
  intent: TaskIntent | null,
  initial: ProjectSpace,
) {
  if (useWorkspace.getState().dock !== owner || initial.projectId !== owner.ref.projectId) return;
  if (!intent) {
    applyDock({ ref: owner.ref, tab: owner.tab });
    return;
  }
  const tab =
    intent.kind === "mine" || intent.kind === "handoff" || intent.kind === "batch"
      ? "mine"
      : "workers";
  applyDock({ ref: owner.ref, tab, editor: { id: ++editorId, intent, initial } });
}

export function markTaskEdited(owner: TaskDockState, question: string) {
  const { dock, discardQuestion } = useWorkspace.getState();
  if (dock === owner && dock.editor && !discardQuestion)
    useWorkspace.setState({ discardQuestion: question });
}

export function beginTaskSave() {
  const { dock } = useWorkspace.getState();
  if (dock?.editor) useWorkspace.setState({ saving: true });
  return () => {
    if (useWorkspace.getState().dock === dock) useWorkspace.setState({ saving: false });
  };
}

export function selectWorkspace(ref: ScopedProjectRef, select: () => void) {
  const { dock } = useWorkspace.getState();
  const open = () => {
    select();
    showWorkspaceDialog({ kind: "open", ref });
  };
  if (dock && scopedProjectKey(ref) !== scopedProjectKey(dock.ref))
    requestDock({ ref, tab: dock.tab }, open);
  else open();
}
