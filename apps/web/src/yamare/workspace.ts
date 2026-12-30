import { scopedProjectKey } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedProjectRef } from "@t3tools/contracts/environment";
import * as Schema from "effect/Schema";
import { create } from "zustand";

import { readLocalStorageValue, writeLocalStorageValue } from "~/hooks/useLocalStorage";

export type WorkspaceDialog =
  | { kind: "new"; environmentId: EnvironmentId }
  | { kind: "project" | "open"; ref: ScopedProjectRef }
  | { kind: "bot"; ref: ScopedProjectRef; threadId?: ThreadId };

export type TaskTab = "mine" | "workers";
export type TaskDockState = { ref: ScopedProjectRef; tab: TaskTab };

interface WorkspaceState {
  dialog: WorkspaceDialog | null;
  dock: TaskDockState | null;
}

// Keep dialogs out of persisted UI state. A restart must never replay a send or folder choice.
export const useWorkspace = create<WorkspaceState>(() => ({ dialog: null, dock: null }));

export function showWorkspaceDialog(dialog: WorkspaceDialog | null) {
  useWorkspace.setState({ dialog });
}

const dockPreference = Schema.Literals(["workers", "mine", "closed"]);
const preferenceKey = "yamare:task-dock:v1";

export function restoreTaskDock(ref: ScopedProjectRef) {
  const tab = readLocalStorageValue(preferenceKey, "workers", dockPreference);
  if (tab !== "closed" && window.matchMedia("(min-width: 64rem)").matches) {
    useWorkspace.setState({ dock: { ref, tab } });
  }
}

export function showTaskDock(ref: ScopedProjectRef | null, tab: TaskTab = "workers") {
  useWorkspace.setState({ dock: ref && { ref, tab } });
  writeLocalStorageValue(preferenceKey, ref ? tab : "closed", "workers", dockPreference);
}

export function selectWorkspace(ref: ScopedProjectRef) {
  const { dock } = useWorkspace.getState();
  if (dock && scopedProjectKey(dock.ref) !== scopedProjectKey(ref)) showTaskDock(ref, dock.tab);
  showWorkspaceDialog({ kind: "open", ref });
}
