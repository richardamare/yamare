import { EnvironmentId, NodeId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ProjectSpaceContent, ProjectSpaceTask } from "@t3tools/contracts/projectSpace";
import { describe, expect, it } from "vite-plus/test";

import { taskStatusGroups } from "./taskStatusGroups.ts";
import {
  checkpoint,
  captureTask,
  untrackedWorkers,
  existingThreadRequestDisplay,
  handoffBrief,
  linkedTask,
  taskBrief,
  updateTask,
  workerStatus,
  workerRequestDisplay,
  workerCheckIn,
} from "./workerTasks.ts";

describe("worker tasks", () => {
  it("offers a single capture per new local worker and preserves existing evidence and reviewers", () => {
    const parentThreadId = ThreadId.make("coordinator");
    const at = "2026-03-24T11:00:00Z";
    const source = (id: string) => ({
      threadId: ThreadId.make(id),
      title: "Same title",
      model: "review",
      status: "Done" as const,
      capture: { parentThreadId, subagentId: NodeId.make(id + "-node") },
      description: "Do not copy this working prompt",
      result: "Omitted preview",
    });
    const author = source("author");
    const previous = {
      ...captureTask(author, "task", at),
      reviewThreadId: ThreadId.make("reviewer"),
    };
    const remaining = untrackedWorkers(
      [
        author,
        source("reviewer"),
        source("new"),
        source("new"),
        { ...source("native"), capture: undefined },
        { ...source("detached"), threadId: null },
      ],
      [previous],
    );
    expect(remaining).toHaveLength(1);
    const task = captureTask(remaining[0]!, "other", at);
    expect(task).toMatchObject({
      threadId: "new",
      status: "In Progress",
      description: "",
      capture: { subagentId: "new-node" },
    });
    expect(task.evidence).toBeUndefined();
    expect(
      checkpoint({ ...source("live"), status: "In Progress" }, undefined, "one", at).capture,
    ).toEqual(source("live").capture);
    expect(untrackedWorkers([source("new")], [previous, task])).toEqual([]);
  });
  it("only folds the exact generated options of the corresponding message", () => {
    const brief = taskBrief({
      title: "Check launch",
      description: "Keep the ticket visible.",
      requestId: "msg-1",
      instanceId: "local",
      model: "reviewer",
      isolation: "worktree",
      reviewOf: ThreadId.make("author"),
    });
    const display = workerRequestDisplay(brief, "msg-1");
    expect(display?.text).toContain("Keep the ticket visible.");
    expect(display?.text).not.toContain("clientRequestId");
    expect(display?.request.role).toBe("review");
    expect(display?.request.isolation).toBe("worktree");
    expect(workerRequestDisplay(brief, "msg-2")).toBeNull();
    expect(workerRequestDisplay(brief + " More instructions.", "msg-1")).toBeNull();
    expect(
      workerRequestDisplay(brief.replace('{"title"', '{"extra":true,"title"'), "msg-1"),
    ).toBeNull();
    expect(workerRequestDisplay(brief.replace('{"title"', "xxx"), "msg-1")).toBeNull();
  });
  it("requests a status review from links without sharing worker prompts or results", () => {
    const row = {
      threadId: ThreadId.make("worker-a"),
      title: "Verify evidence",
      status: "Needs You" as const,
      description: "PRIVATE note",
      result: "PRIVATE finding",
    };
    const brief = workerCheckIn([row], EnvironmentId.make("here"));
    expect(brief).toContain("[Needs You]");
    expect(brief).toContain("Verify evidence");
    expect(brief).toContain("here/worker-a");
    expect(brief).toContain("Only report");
    expect(brief).not.toContain("PRIVATE");
  });
  it.each([
    ["pending", false, false, "Queued"],
    ["waiting", true, false, "Needs You"],
    ["waiting", false, false, "Blocked"],
    ["interrupted", false, false, "Blocked"],
    ["running", true, true, "Needs You"],
    ["completed", false, true, "In Progress"],
    ["completed", false, false, "Done"],
    ["failed", false, false, "Failed"],
    ["cancelled", false, false, "Cancelled"],
  ] as const)("shows %s with answer=%j and active=%j as %s", (status, answer, active, expected) => {
    expect(workerStatus(status, answer, active)).toBe(expected);
  });

  it("keeps decisions first and lets a user reopen the finished group", () => {
    const input = {
      tasks: ["Done", "Needs You", "Blocked", "In Progress", "To Verify", "Needs You"].map(
        (status) => ({ status }),
      ),
      open: {},
      counts: new Map<string, number>(),
      order: [],
      statusFilter: null,
      statuses: [],
    };
    const { groups } = taskStatusGroups(input);
    expect(groups.map(({ title, count, open }) => [title, count, open])).toEqual([
      ["Needs You", 2, true],
      ["Blocked", 1, true],
      ["In Progress", 1, true],
      ["To Verify", 1, true],
      ["Done", 1, false],
    ]);
    expect(taskStatusGroups({ ...input, open: { done: true } }).groups.at(-1)?.open).toBe(true);
  });

  it("targets a specific instance and worktree without inferring the model's provider", () => {
    const brief = taskBrief({
      title: "Test",
      description: "Report evidence",
      instanceId: "work-account",
      model: "example-v2",
      isolation: "worktree",
    });
    expect(brief).toContain("delegate_task");
    expect(brief).toContain('"providerInstanceId":"work-account"');
    expect(brief).toContain('"model":"example-v2"');
    expect(brief).toContain('"worktree"');
    expect(brief).toContain("Report evidence");
  });

  it("continues the same worker without starting another", () => {
    const brief = taskBrief({
      title: "Review",
      description: "Recheck the change",
      isolation: "shared",
      followup: ThreadId.make("thread:delegated-task:command%3Amcp%3Aworker-1"),
      requestId: "follow-worker",
      environmentId: EnvironmentId.make("test"),
    });
    const direct = existingThreadRequestDisplay(brief, "follow-worker");
    expect(direct).toContain("worker-1");
    expect(direct).not.toContain("clientRequestId");
    expect(brief).toContain("t3_thread_send");
    expect(brief).toContain("worker-1");
    expect(brief).not.toContain("delegate_task");
  });

  it("addresses a named bot with an exact idempotent request and retains its conversation", () => {
    const brief = taskBrief({
      title: "Proofread",
      description: "Check headings",
      isolation: "shared",
      followup: ThreadId.make("editor-id"),
      environmentId: EnvironmentId.make("desk"),
      assistantName: "Editor",
      requestId: "send-17",
    });
    expect(brief).toContain("Editor");
    const visible = existingThreadRequestDisplay(brief, "send-17");
    expect(visible).toContain("Editor");
    expect(visible).not.toContain("clientRequestId");
    expect(existingThreadRequestDisplay(brief, "unrelated")).toBeNull();
    expect(existingThreadRequestDisplay(brief + " Other text", "send-17")).toBeNull();
    expect(
      existingThreadRequestDisplay(
        brief.replace('{"threadId"', '{"new":true,"threadId"'),
        "send-17",
      ),
    ).toBeNull();
    expect(brief).toContain('{"threadId":"editor-id","mode":"queue","clientRequestId":"send-17"}');
    expect(brief).not.toContain("delegate_task");
  });

  it("updates the original checkpoint without truncating the result behind a long prompt", () => {
    const at = "2026-03-01T10:00:00Z";
    const worker = {
      threadId: ThreadId.make("worker-1"),
      title: "Test a change",
      description: "x".repeat(9000),
      result: "Evidence",
      status: "Done" as const,
      model: "sonnet",
    };
    const first = checkpoint(worker, undefined, "one", at);
    expect(first.description).toHaveLength(4000);
    expect(first.evidence?.text).toBe("Evidence");
    expect(first.status).toBe("To Verify");
    const mine = { ...first, description: "Keep my decision", title: "My title" };
    const again = checkpoint(
      { ...worker, result: "z".repeat(6000) },
      linkedTask([mine], worker.threadId),
      "two",
      at,
    );
    expect(again).toMatchObject({
      title: "My title",
      description: "Keep my decision",
      id: "one",
      evidence: { partial: true },
    });
    expect(again.evidence?.text).toHaveLength(4000);
    expect(linkedTask([mine], null)).toBeUndefined();
    const failed = checkpoint(
      { ...worker, status: "Failed", result: "No connection" },
      first,
      "two",
      at,
    );
    expect(failed.status).toBe("Needs You");
    expect(failed.evidence).toEqual(first.evidence);
  });

  it("retains worker evidence and records a second worker's review without self-approval", () => {
    const at = "2026-03-01T10:00:00Z";
    const author = ThreadId.make("author");
    const reviewer = ThreadId.make("reviewer");
    const task: ProjectSpaceTask = {
      id: "one",
      title: "Ship",
      createdAt: at,
      updatedAt: at,
      status: "In Review",
      description: "Decision",
      threadId: author,
      reviewThreadId: reviewer,
      evidence: { text: "Ran 13 tests", recordedAt: at, partial: false },
    };
    const result = checkpoint(
      {
        threadId: reviewer,
        status: "Done",
        result: "Checked revision a22",
        model: "other",
        title: "Review",
        description: "",
      },
      linkedTask([task], reviewer),
      "other",
      at,
    );
    expect(result).toMatchObject({
      id: "one",
      threadId: author,
      evidence: task.evidence,
      review: { text: "Checked revision a22" },
      status: "To Verify",
    });
    const environmentId = EnvironmentId.make("local");
    const handoff = handoffBrief([result], environmentId);
    expect(handoff).toContain("t3-thread://v2/local/author");
    expect(handoff).toContain("t3-thread://v2/local/reviewer");
    expect(handoff).toContain("Decision");
    expect(handoff).toContain("Checked revision a22");
    expect(handoff).toContain("Ran 13 tests");
    expect(handoff).not.toContain("\\n");
    expect(handoffBrief([], environmentId)).not.toContain("Decision");
    const review = taskBrief({
      title: "Independent check",
      environmentId,
      instanceId: "provider-b",
      model: "other",
      isolation: "shared",
      reviewOf: author,
      description: "Read only",
      requestId: "dispatch-1",
    });
    expect(review).toContain('"role":"review"');
    expect(review).toContain('"clientRequestId":"dispatch-1"');
    expect(review).toContain("t3-thread://v2/local/author");
    expect(review).not.toContain("Decision");
  });

  it("saves a checkpoint separately from the worker result until the owner verifies it", () => {
    const space: ProjectSpaceContent = {
      instructions: "Review the release",
      knowledge: [],
      assistants: [],
      coordinatorThreadId: ThreadId.make("decisions"),
      tasks: [],
    };
    const at = "2026-02-01T10:00:00Z";
    const task: ProjectSpaceTask = {
      id: "task-1",
      title: "Release notes",
      description: "Tested the link",
      threadId: ThreadId.make("reviewer"),
      status: "To Verify",
      createdAt: at,
      updatedAt: at,
    };
    const first = updateTask(space, task);
    const second = updateTask(first, { ...task, status: "Done" });
    expect(space.tasks).toEqual([]);
    expect(first.tasks[0]?.status).toBe("To Verify");
    expect(second.tasks).toEqual([{ ...task, status: "Done" }]);
    expect(second.instructions).toBe(space.instructions);
  });
});
