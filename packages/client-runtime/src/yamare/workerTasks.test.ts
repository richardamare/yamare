import { ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ProjectSpaceContent, ProjectSpaceTask } from "@t3tools/contracts/projectSpace";
import { describe, expect, it } from "vite-plus/test";

import { taskStatusGroups } from "./taskStatusGroups.ts";
import { taskBrief, updateTask, workerStatus } from "./workerTasks.ts";

describe("worker tasks", () => {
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
      followup: ThreadId.make("worker-1"),
    });
    expect(brief).toContain("t3_thread_send");
    expect(brief).toContain("worker-1");
    expect(brief).not.toContain("delegate_task");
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
