import {
  scopeProjectRef,
  scopedProjectKey,
  scopeThreadRef,
} from "@t3tools/client-runtime/environment";
import { threadKey } from "@t3tools/client-runtime/state/entities";
import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import {
  PROJECT_TASK_INDEX_PAGE_SIZE,
  type ProjectTaskIndex,
} from "@t3tools/contracts/projectSpace";
import { describe, expect, it } from "vite-plus/test";

import { makeThreadFixture } from "../test-fixtures";
import type { SidebarProjectGroupMember } from "../sidebarProjectGrouping";
import { indexedTasks, taskPages } from "./taskIndex";

const here = EnvironmentId.make("here");
const there = EnvironmentId.make("there");
const id = ProjectId.make("repeated-project");
const worker = ThreadId.make("repeated-worker");
const at = "2026-03-24T11:00:00Z";
const fixture = (environmentId: EnvironmentId): SidebarProjectGroupMember => ({
  id,
  environmentId,
  title: "Site",
  environmentLabel: environmentId,
  workspaceRoot: "/workspace",
  physicalProjectKey: scopedProjectKey(scopeProjectRef(environmentId, id)),
  defaultModelSelection: null,
  scripts: [],
  createdAt: at,
  updatedAt: at,
});
const projects = new Map(
  [here, there].map((env) => [scopedProjectKey(scopeProjectRef(env, id)), fixture(env)]),
);
const data: ProjectTaskIndex = [
  {
    projectId: id,
    moreWorkers: false,
    tasks: [{ id: "task", title: "Test", status: "Needs You", updatedAt: at }],
    workers: [{ threadId: worker, title: "Proof", status: "running", updatedAt: at }],
  },
];
const pages = [here, there].map((environmentId) => ({ environmentId, data }));

describe("task overview", () => {
  it("uses stable, bounded pages within one environment", () => {
    const refs = Array.from({ length: PROJECT_TASK_INDEX_PAGE_SIZE + 1 }, (_, i) =>
      scopeProjectRef(here, ProjectId.make(`p-${i}`)),
    );
    refs.push(scopeProjectRef(here, ProjectId.make("p-0")), scopeProjectRef(there, id));
    expect(taskPages(refs)).toEqual(taskPages(refs.toReversed()));
    expect(taskPages(refs).map((p) => [p.environmentId, p.input.projectIds.length])).toEqual([
      [here, PROJECT_TASK_INDEX_PAGE_SIZE],
      [here, 1],
      [there, 1],
    ]);
  });
  it("keeps duplicate names and local task IDs on different computers distinct", () => {
    const rows = indexedTasks("mine", projects, pages, [], new Set());
    expect(rows).toHaveLength(2);
    expect(new Set(rows.map((row) => row.id)).size).toBe(2);
    expect(new Set(rows.map((row) => row.label)).size).toBe(2);
    for (const row of rows) {
      expect(row.ref.environmentId).toBe(row.project.environmentId);
      expect(row.source).toEqual({ kind: "mine", taskId: "task" });
    }
    const scoped = new Map(projects);
    scoped.delete(scopedProjectKey(scopeProjectRef(there, id)));
    expect(indexedTasks("mine", scoped, pages, [], new Set())).toHaveLength(1);
  });
  it("uses the right worker's approvals, ignores hidden threads and excludes archived projects", () => {
    const shell = makeThreadFixture({
      environmentId: here,
      projectId: id,
      id: worker,
      hasPendingApprovals: true,
    });
    const rows = indexedTasks("workers", projects, pages, [shell], new Set());
    expect(rows.find((row) => row.ref.environmentId === here)?.status).toBe("Needs You");
    expect(rows.find((row) => row.ref.environmentId === there)?.status).toBe("In Progress");
    const hidden = new Set([threadKey(scopeThreadRef(there, worker))]);
    expect(indexedTasks("workers", projects, pages, [shell], hidden)).toHaveLength(1);
    const archived = new Map(projects);
    archived.set(scopedProjectKey(scopeProjectRef(here, id)), { ...fixture(here), archivedAt: at });
    expect(indexedTasks("workers", archived, pages, [shell], hidden)).toEqual([]);
  });
});
