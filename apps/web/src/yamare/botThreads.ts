import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { ScopedProjectRef } from "@t3tools/contracts/environment";
import type { ProjectSpace } from "@t3tools/contracts/projectSpace";

export function botList(
  project: ScopedProjectRef,
  space: Pick<ProjectSpace, "coordinatorThreadId" | "assistants">,
) {
  const ids = new Set(space.assistants.map(({ threadId }) => threadId));
  if (space.coordinatorThreadId) ids.add(space.coordinatorThreadId);
  return { project, ids };
}

export type BotList = ReturnType<typeof botList>;

// Only deduplicate ordinary active rows. The other shelves, search, groups and
// anything requesting attention retain their full native thread controls.
export function isIdleBot(thread: EnvironmentThreadShell, bots: BotList): boolean {
  if (
    thread.environmentId !== bots.project.environmentId ||
    thread.projectId !== bots.project.projectId ||
    !bots.ids.has(thread.id)
  )
    return false;
  return !(
    thread.pinnedAt ||
    thread.group ||
    thread.handoff ||
    thread.workflowRun ||
    thread.limitRecovery ||
    thread.hasPendingApprovals ||
    thread.hasPendingUserInput ||
    thread.pendingSubagentRequest ||
    thread.pendingGuestMessageCount ||
    thread.hasActionableProposedPlan ||
    thread.runningSubagentCount ||
    thread.pendingBackgroundTasks.length ||
    thread.remoteWorking ||
    thread.runtime?.lastError ||
    (thread.runtime && thread.runtime.status !== "completed") ||
    (thread.latestRun && thread.latestRun.status !== "completed")
  );
}
