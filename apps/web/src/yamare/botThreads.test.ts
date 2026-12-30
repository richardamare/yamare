import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ProjectId, RunId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it } from "vite-plus/test";
import { makeThreadFixture } from "../test-fixtures";
import { botList, isIdleBot } from "./botThreads";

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
  });
});
