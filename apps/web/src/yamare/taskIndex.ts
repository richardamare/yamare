import {
  scopeProjectRef,
  scopedProjectKey,
  scopeThreadRef,
} from "@t3tools/client-runtime/environment";
import { threadKey } from "@t3tools/client-runtime/state/entities";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { workerStatus } from "@t3tools/client-runtime/yamare/worker-tasks";
import type { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedProjectRef } from "@t3tools/contracts/environment";
import {
  PROJECT_TASK_INDEX_PAGE_SIZE,
  type ProjectTaskIndex,
} from "@t3tools/contracts/projectSpace";

import type { SidebarProjectGroupMember } from "~/sidebarProjectGrouping";
import type { ListedTask } from "./TaskList";
import type { TaskTab } from "./workspace";

export interface TaskPage {
  environmentId: EnvironmentId;
  input: { projectIds: ProjectId[] };
}

/** A stable order keeps activity in one project from reshuffling requests for every other one. */
export function taskPages(projects: readonly ScopedProjectRef[]): TaskPage[] {
  const environments = new Map<EnvironmentId, Set<ProjectId>>();
  for (const { environmentId, projectId } of projects) {
    const ids = environments.get(environmentId) ?? new Set<ProjectId>();
    ids.add(projectId);
    environments.set(environmentId, ids);
  }
  return [...environments.keys()].sort().flatMap((environmentId) => {
    const ids = [...(environments.get(environmentId) ?? [])].sort();
    const pages: TaskPage[] = [];
    for (let i = 0; i < ids.length; i += PROJECT_TASK_INDEX_PAGE_SIZE)
      pages.push({
        environmentId,
        input: { projectIds: ids.slice(i, i + PROJECT_TASK_INDEX_PAGE_SIZE) },
      });
    return pages;
  });
}

export interface IndexedTask {
  id: string;
  ref: ScopedProjectRef;
  project: SidebarProjectGroupMember;
  title: string;
  label: string;
  status: ListedTask["status"];
  updatedAt: string;
  source: { kind: "mine"; taskId: string } | { kind: "workers"; threadId: ThreadId };
}

export function indexedTasks(
  tab: TaskTab,
  projects: ReadonlyMap<string, SidebarProjectGroupMember>,
  pages: readonly { environmentId: EnvironmentId; data: ProjectTaskIndex }[],
  threads: readonly EnvironmentThreadShell[],
  hidden: ReadonlySet<string>,
): IndexedTask[] {
  const shells = new Map(
    threads.map((thread) => [threadKey(scopeThreadRef(thread.environmentId, thread.id)), thread]),
  );
  const rows: IndexedTask[] = [];
  const repeatedNames = new Map<string, number>();
  for (const { title } of projects.values())
    repeatedNames.set(title, (repeatedNames.get(title) ?? 0) + 1);
  for (const { environmentId, data } of pages) {
    for (const { projectId, tasks, workers } of data) {
      const ref = scopeProjectRef(environmentId, projectId);
      const key = scopedProjectKey(ref);
      const project = projects.get(key);
      if (
        !project ||
        project.archivedAt ||
        project.id !== projectId ||
        project.environmentId !== environmentId
      )
        continue;
      const label =
        (repeatedNames.get(project.title) ?? 0) > 1
          ? [project.title, project.environmentLabel, project.workspaceRoot]
              .filter(Boolean)
              .join(" · ")
          : project.title;
      for (const task of tasks) {
        const { id, title, updatedAt, status, botThreadId } = task;
        if (tab === "mine") {
          rows.push({
            id: JSON.stringify([key, "task", id]),
            project,
            ref,
            title,
            label,
            status,
            updatedAt,
            source: { kind: "mine", taskId: id },
          });
        } else if (
          botThreadId &&
          !hidden.has(threadKey(scopeThreadRef(environmentId, botThreadId)))
        ) {
          rows.push({
            id: JSON.stringify([key, "bot", id]),
            project,
            ref,
            title,
            label,
            status,
            updatedAt,
            source: { kind: "workers", threadId: botThreadId },
          });
        }
      }
      if (tab === "mine") continue;
      for (const worker of workers) {
        const thread = threadKey(scopeThreadRef(environmentId, worker.threadId));
        if (hidden.has(thread)) continue;
        const shell = shells.get(thread);
        if (shell && (shell.projectId !== projectId || shell.archivedAt)) continue;
        const needsAnswer = !!(
          shell?.hasPendingApprovals ||
          shell?.hasPendingUserInput ||
          shell?.pendingSubagentRequest
        );
        const status = workerStatus(worker.status, needsAnswer, !!shell?.runningSubagentCount);
        rows.push({
          id: JSON.stringify([key, "worker", worker.threadId]),
          project,
          ref,
          title: worker.title,
          label,
          status,
          updatedAt: worker.updatedAt,
          source: { kind: "workers", threadId: worker.threadId },
        });
      }
    }
  }
  return rows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id));
}
