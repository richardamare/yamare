import {
  scopeProjectRef,
  scopedProjectKey,
  scopedThreadKey,
} from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { ScopedProjectRef, ScopedThreadRef } from "@t3tools/contracts/environment";
import { useEffect, useState } from "react";
import { followProjectTasks, useWorkspace } from "./workspace";

import type { SidebarProjectSnapshot } from "~/sidebarProjectGrouping";
import { useQuietThreadShellSelector } from "~/state/entities";
import { useRegisterProjectChat } from "./compactComposer";
import { useProjectSpace } from "./projectSpace";
import { botList, receiptTransitionKey } from "./botThreads";

export const projectRefFor = (group: SidebarProjectSnapshot, current: ScopedProjectRef | null) =>
  group.memberProjectRefs.find(
    (ref) => current && scopedProjectKey(current) === scopedProjectKey(ref),
  ) ?? scopeProjectRef(group.environmentId, group.id);

export function useWorkspaceShelf(
  groups: readonly SidebarProjectSnapshot[],
  selected: readonly SidebarProjectSnapshot[],
  route: ScopedThreadRef | null,
  threads: readonly EnvironmentThreadShell[],
) {
  const [botsOpen, setBotsOpen] = useState(true);
  const projectId = useQuietThreadShellSelector(route, (thread) => thread?.projectId ?? null);
  const current = route && projectId ? scopeProjectRef(route.environmentId, projectId) : null;
  const environment = route?.environmentId;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- keep an open task dock scoped to the selected chat on history and deep-link navigation
  useEffect(() => {
    if (environment && projectId) followProjectTasks(scopeProjectRef(environment, projectId));
  }, [environment, projectId]);
  const active =
    selected.length === 1
      ? selected[0]
      : (groups.find(
          (group) =>
            current &&
            group.memberProjectRefs.some(
              (ref) => scopedProjectKey(ref) === scopedProjectKey(current),
            ),
        ) ?? (groups.length === 1 ? groups[0] : undefined));
  const activeRef = active ? projectRefFor(active, current) : null;
  const { data: space, error, refresh } = useProjectSpace(activeRef);
  const dockRef = useWorkspace((state) =>
    state.dock?.all && !state.dock.editor ? undefined : state.dock?.ref,
  );
  const changes =
    activeRef && space && (!dockRef || scopedProjectKey(dockRef) !== scopedProjectKey(activeRef))
      ? receiptTransitionKey(activeRef, space.tasks, threads)
      : "";
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- refresh the project badge when a linked worker changes state with the task dock closed
  useEffect(() => {
    if (changes) refresh();
  }, [changes, refresh]);
  const roles = activeRef && space ? botList(activeRef, space) : null;
  useRegisterProjectChat(
    route &&
      roles &&
      roles.project.environmentId === route.environmentId &&
      roles.ids.has(route.threadId)
      ? scopedThreadKey(route)
      : null,
    !!route && route.threadId === space?.coordinatorThreadId,
  );
  return {
    active,
    activeRef,
    current,
    space,
    error,
    refresh,
    botsOpen,
    setBotsOpen,
    visibleBots:
      !roles || error
        ? null
        : botsOpen
          ? roles
          : {
              ...roles,
              ids: new Set(space?.coordinatorThreadId ? [space.coordinatorThreadId] : []),
            },
  };
}

export type WorkspaceShelf = ReturnType<typeof useWorkspaceShelf>;
