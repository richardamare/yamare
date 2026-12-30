import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { resolveThreadListRowStatus } from "@t3tools/client-runtime/state/thread-status";
import type { ThreadId } from "@t3tools/contracts/baseSchemas";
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
    resolveThreadListRowStatus(thread) !== "ready" ||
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

// The dock listens to individual linked threads. When closed, reuse the sidebar's quiet
// shells for the badge. Never fetch on streamed text or open every saved conversation.
export function receiptTransitionKey(
  ref: ScopedProjectRef,
  tasks: ProjectSpace["tasks"],
  threads: readonly EnvironmentThreadShell[],
) {
  const relevant = new Set<ThreadId>();
  for (const { status, capture, dispatch, threadId } of tasks) {
    if (
      status !== "In Progress" &&
      status !== "In Review" &&
      dispatch?.attention !== "missing-worker"
    )
      continue;
    if (dispatch) {
      relevant.add(dispatch.coordinatorThreadId);
      const worker = dispatch.targetThreadId ?? dispatch.assignedThreadId;
      if (worker) relevant.add(worker);
    } else if (capture && threadId) {
      relevant.add(capture.parentThreadId);
      relevant.add(threadId);
    }
  }
  if (!relevant.size) return "";
  const entries = threads
    .filter(
      (thread) =>
        thread.environmentId === ref.environmentId &&
        thread.projectId === ref.projectId &&
        relevant.has(thread.id),
    )
    .map((thread) =>
      JSON.stringify([
        thread.id,
        thread.latestRun?.runId,
        thread.latestRun?.status,
        thread.runningSubagentCount,
        thread.hasPendingApprovals,
        thread.hasPendingUserInput,
      ]),
    )
    .sort();
  return JSON.stringify([ref.environmentId, ref.projectId, entries]);
}

/** Re-enter an ordinary project without repeatedly asking the owner to set up a coordinator. */
export function lastRegularThread(
  project: ScopedProjectRef,
  bots: ProjectSpace["assistants"],
  threads: readonly EnvironmentThreadShell[],
): ThreadId | null {
  const assigned = new Set(bots.map(({ threadId }) => threadId));
  let recent: EnvironmentThreadShell | undefined;
  for (const thread of threads) {
    if (
      thread.environmentId !== project.environmentId ||
      thread.projectId !== project.projectId ||
      thread.archivedAt ||
      thread.delegatedFrom ||
      thread.lineage.relationshipToParent === "subagent" ||
      assigned.has(thread.id)
    )
      continue;
    if (
      !recent ||
      (thread.lastVisitedAt ?? thread.updatedAt) > (recent.lastVisitedAt ?? recent.updatedAt)
    )
      recent = thread;
  }
  return recent?.id ?? null;
}
