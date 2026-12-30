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
  | { kind: "open" | "agents"; ref: ScopedProjectRef }
  | {
      kind: "project";
      ref: ScopedProjectRef;
      setup?: "start" | "choose";
      suggestedCoordinator?: ThreadId;
    }
  | { kind: "bot"; ref: ScopedProjectRef; threadId?: ThreadId };

export type TaskTab = "mine" | "workers";
export type TaskDockState = {
  ref: ScopedProjectRef;
  tab: TaskTab;
  /** While editing a row, ref identifies the exact project, including its environment. */
  all?: boolean;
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

const dockPreference = Schema.Literals(["workers", "mine", "all-mine", "all-workers", "closed"]);
const preferenceKey = "yamare:task-dock:v1";
const hasRoomForDock = () => window.matchMedia("(min-width: 64rem)").matches;

export function restoreTaskDock(ref: ScopedProjectRef) {
  const tab = readLocalStorageValue(preferenceKey, "closed", dockPreference);
  if (!useWorkspace.getState().dock && tab !== "closed" && hasRoomForDock()) {
    const all = tab === "all-mine" || tab === "all-workers";
    useWorkspace.setState({
      dock: {
        ref,
        tab: tab === "all-mine" || tab === "mine" ? "mine" : "workers",
        ...(all ? { all: true } : {}),
      },
    });
  }
}

function applyDock(dock: TaskDockState | null) {
  useWorkspace.setState({ dock, discardQuestion: null, saving: false });
  const preference = !dock ? "closed" : dock.all ? (`all-${dock.tab}` as const) : dock.tab;
  writeLocalStorageValue(preferenceKey, preference, "closed", dockPreference);
}

// A project change can come from the sidebar, history or a deep link while a
// task is open. Keep the form mounted until the owner agrees to discard it.
let editorId = 0;
let confirming = false;
function requestDock(next: TaskDockState | null, after?: () => void | Promise<void>) {
  const { dock, discardQuestion, saving } = useWorkspace.getState();
  if (saving || confirming) return;
  function proceed() {
    applyDock(next);
    return after?.();
  }
  if (!discardQuestion) return proceed();
  const decision = requestConfirmDialog(discardQuestion, { variant: "destructive" }, window);
  if (!decision) return;
  confirming = true;
  return decision.then((accepted) => {
    confirming = false;
    const current = useWorkspace.getState();
    if (accepted && !current.saving && current.dock === dock) return proceed();
  });
}

export function showTaskDock(ref: ScopedProjectRef | null, tab: TaskTab = "workers") {
  requestDock(ref && { ref, tab });
}

/** A narrow task panel covers the chat. Wait for any draft confirmation before navigating. */
export function revealWorkspaceChat(open: () => void | Promise<void>, project?: ScopedProjectRef) {
  const { dock } = useWorkspace.getState();
  if (dock && !hasRoomForDock()) return requestDock(null, open);
  if (dock && project && (dock.all || scopedProjectKey(project) !== scopedProjectKey(dock.ref))) {
    return requestDock({ ref: project, tab: dock.tab }, open);
  }
  return open();
}

export function showAllTasks(ref: ScopedProjectRef, tab: TaskTab, after?: () => void) {
  requestDock({ ref, tab, all: true }, after);
}

export function openIndexedTask(
  owner: TaskDockState,
  ref: ScopedProjectRef,
  space: ProjectSpace,
  taskId?: string,
) {
  if (
    !owner.all ||
    owner.editor ||
    useWorkspace.getState().dock !== owner ||
    ref.projectId !== space.projectId
  )
    return false;
  const task = taskId === undefined ? undefined : space.tasks.find((item) => item.id === taskId);
  if (taskId !== undefined && !task) return false;
  if (!task && owner.tab === "workers" && !space.coordinatorThreadId) {
    showWorkspaceDialog({ kind: "project", ref, setup: "choose" });
    return true;
  }
  applyDock({
    ref,
    tab: task ? "mine" : owner.tab,
    all: true,
    editor: {
      id: ++editorId,
      initial: space,
      intent: task ? { kind: "mine", task } : { kind: owner.tab },
    },
  });
  return true;
}

export function followProjectTasks(ref: ScopedProjectRef) {
  const { dock } = useWorkspace.getState();
  if (dock && !dock.all && scopedProjectKey(dock.ref) !== scopedProjectKey(ref))
    showTaskDock(ref, dock.tab);
}

export type AssignmentChoice = { kind: "bot"; threadId: ThreadId } | { kind: "preset"; id: string };

export function startDelegation(
  ref: ScopedProjectRef,
  initial: ProjectSpace,
  choice?: AssignmentChoice,
) {
  if (initial.projectId !== ref.projectId || !initial.coordinatorThreadId) return;
  requestDock({
    ref,
    tab: "workers",
    editor: {
      id: ++editorId,
      intent: { kind: "workers", ...(choice && { choice, saved: initial }) },
      initial,
    },
  });
}

export function setTaskEditor(
  owner: TaskDockState,
  intent: TaskIntent | null,
  initial: ProjectSpace,
) {
  if (useWorkspace.getState().dock !== owner || initial.projectId !== owner.ref.projectId) return;
  if (!intent) {
    applyDock({ ref: owner.ref, tab: owner.tab, ...(owner.all ? { all: true } : {}) });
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
  void revealWorkspaceChat(() => {
    select();
    showWorkspaceDialog({ kind: "open", ref });
  }, ref);
}
