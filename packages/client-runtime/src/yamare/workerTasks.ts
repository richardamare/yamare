import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ProjectSpaceContent, ProjectSpaceTask } from "@t3tools/contracts/projectSpace";
import type { OrchestrationV2TurnItemStatus } from "@t3tools/contracts/orchestrationV2";

import type { ThreadSubagentOverviewRow } from "../state/threadSubagents.ts";
import type { DEFAULT_STATUS_GROUP_ORDER } from "./taskStatusGroups.ts";

type Status = (typeof DEFAULT_STATUS_GROUP_ORDER)[number];
const attention = { answer: "Needs You", running: "In Progress" } as const;
const statusNames: Readonly<Record<OrchestrationV2TurnItemStatus, Status>> = {
  idle: "Queued",
  pending: "Queued",
  running: "In Progress",
  waiting: "Blocked",
  completed: "Done",
  interrupted: "Blocked",
  cancelled: "Cancelled",
  failed: "Failed",
};

export function workerStatus(
  status: OrchestrationV2TurnItemStatus,
  needsAnswer: boolean,
  runningChild: boolean,
): Status {
  if (needsAnswer) return attention.answer;
  if (runningChild && status === "completed") return attention.running;
  return statusNames[status];
}

export function asWorkerTask(row: ThreadSubagentOverviewRow) {
  const agent = row.rawSubagent ?? row.subagent;
  const child = row.childShell;
  const message = child?.latestVisibleMessage;
  const result =
    agent?.result?.trim() || (message?.role === "assistant" ? message.text.trim() : "");
  const title =
    child?.title.trim() ||
    agent?.title?.trim() ||
    agent?.prompt?.trim().split("\n")[0]?.slice(0, 115) ||
    row.workflowGroup?.workflow.title ||
    "Worker";
  return {
    id: row.key,
    row,
    title,
    description: agent?.prompt?.trim() ?? "",
    result: child?.lastError?.trim() || result || agent?.progress?.trim() || "",
    status: workerStatus(row.status, child?.pendingRuntimeRequest != null, row.subtreeActive),
    model: agent?.executedModel ?? child?.modelSelection.model ?? agent?.model ?? "",
    provider: agent?.providerInstanceId ?? child?.providerInstanceId ?? null,
    threadId: row.childThreadId,
  };
}

export type WorkerTask = ReturnType<typeof asWorkerTask>;

// Keep a single record until its owner explicitly removes it. A retry or handoff updates that
// record and its thread link, instead of duplicating a personal task every time work resumes.
export function updateTask(
  space: ProjectSpaceContent,
  task: ProjectSpaceTask,
): ProjectSpaceContent {
  const index = space.tasks.findIndex((entry) => entry.id === task.id);
  return { ...space, tasks: index < 0 ? [task, ...space.tasks] : space.tasks.with(index, task) };
}

export function taskBrief(input: {
  title: string;
  description: string;
  instanceId?: string;
  model?: string;
  isolation: "shared" | "worktree";
  followup?: ThreadId;
}): string {
  const delegation = input.followup
    ? `Follow up with the existing worker using t3_thread_send for thread ${JSON.stringify(input.followup)}. Request its result and track completion.`
    : `Delegate this work using delegate_task with isolation ${JSON.stringify(input.isolation)}.${
        input.instanceId && input.model
          ? ` Use target ${JSON.stringify({ providerInstanceId: input.instanceId, model: input.model })}. If unavailable, tell me before substituting.`
          : ""
      }`;
  return [
    delegation,
    "Keep this conversation available while the worker runs. Report the result, verification, blockers and any decision I need to make.",
    "",
    input.title.trim(),
    input.description.trim(),
  ]
    .join("\n")
    .trim();
}
