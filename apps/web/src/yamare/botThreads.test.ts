import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, NodeId, ProjectId, RunId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it } from "vite-plus/test";
import { makeThreadFixture } from "../test-fixtures";
import { botList, isIdleBot, receiptTransitionKey } from "./botThreads";

const project = scopeProjectRef(EnvironmentId.make("local"), ProjectId.make("work"));
const id = ThreadId.make("coordinator");
const assistant = ThreadId.make("reviewer");
const roles = botList(project, {
  coordinatorThreadId: id,
  assistants: [
    { threadId: assistant, name: "Reviewer", instructions: "Review changes", color: "blue" },
  ],
});
const thread = makeThreadFixture({ ...project, id });

describe("project bot rows", () => {
  it("hides only idle duplicates from the exact selected project and environment", () => {
    expect(isIdleBot(thread, roles)).toBe(true);
    expect(isIdleBot({ ...thread, id: assistant }, roles)).toBe(true);
    expect(isIdleBot({ ...thread, id: ThreadId.make("ordinary") }, roles)).toBe(false);
    expect(isIdleBot({ ...thread, projectId: ProjectId.make("outside") }, roles)).toBe(false);
    expect(isIdleBot({ ...thread, environmentId: EnvironmentId.make("remote") }, roles)).toBe(
      false,
    );
  });
  it("retains actions for work, issues, approvals and unreviewed plans", () => {
    for (const change of [
      { hasPendingApprovals: true },
      { hasPendingUserInput: true },
      { pendingGuestMessageCount: 1 },
      { hasActionableProposedPlan: true },
      { remoteWorking: true },
      { runningSubagentCount: 2 },
      { pinnedAt: "2026-04-04T00:00:00.000Z" },
    ])
      expect(isIdleBot({ ...thread, ...change }, roles)).toBe(false);
    const run = {
      runId: RunId.make("run"),
      requestedAt: null,
      startedAt: null,
      completedAt: null,
      assistantMessageId: null,
    };
    for (const status of ["queued", "waiting", "running", "failed", "interrupted"] as const) {
      expect(isIdleBot({ ...thread, latestRun: { ...run, status } }, roles)).toBe(false);
    }
    expect(isIdleBot({ ...thread, latestRun: { ...run, status: "completed" } }, roles)).toBe(true);
    expect(
      isIdleBot(
        {
          ...thread,
          lastVisitedAt: "2026-02-01T10:00:00Z",
          latestRun: { ...run, status: "completed", completedAt: "2026-02-01T11:00:00Z" },
        },
        roles,
      ),
    ).toBe(false);
  });
});

it("refreshes a closed task list on scoped run transitions, independent of title, streaming times and sort order", () => {
  const at = "2026-01-02T00:00:00Z";
  const worker = { ...thread, id: assistant };
  const task = {
    id: "test",
    title: "One",
    description: "",
    status: "In Progress" as const,
    createdAt: at,
    updatedAt: at,
    threadId: assistant,
    capture: { parentThreadId: id, subagentId: NodeId.make("worker-node") },
  };
  const key = receiptTransitionKey(project, [task], [thread, worker]);
  expect(
    receiptTransitionKey(
      project,
      [task],
      [
        { ...worker, title: "Rename", updatedAt: at },
        thread,
        { ...worker, environmentId: EnvironmentId.make("remote"), hasPendingApprovals: true },
      ],
    ),
  ).toBe(key);
  expect(
    receiptTransitionKey(project, [task], [thread, { ...worker, hasPendingApprovals: true }]),
  ).not.toBe(key);
  expect(
    receiptTransitionKey(project, [task], [{ ...thread, runningSubagentCount: 1 }, worker]),
  ).not.toBe(key);
  expect(receiptTransitionKey(project, [{ ...task, status: "Done" }], [thread, worker])).toBe("");
});
