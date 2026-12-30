import { useAtomValue } from "@effect/atom-react";
import {
  scopeProjectRef,
  scopedProjectKey,
  scopeThreadRef,
} from "@t3tools/client-runtime/environment";
import { isPickableProjectMember } from "@t3tools/client-runtime/state/project-grouping";
import { createEnvironmentRpcQueryAtomFamily } from "@t3tools/client-runtime/state/runtime";
import { WS_METHODS } from "@t3tools/contracts/rpc";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import { useNavigate } from "@tanstack/react-router";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import { T, useGT } from "gt-react";
import { PlusIcon, RefreshCwIcon } from "lucide-react";
import type { ReactNode } from "react";

import { ProjectFavicon } from "~/components/ProjectFavicon";
import { Button } from "~/components/ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "~/components/ui/menu";
import { connectionAtomRuntime } from "~/connection/runtime";
import { useSidebarProjectGroups } from "~/hooks/useSidebarProjectGroups";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { useHiddenThreadKeys, useQuietThreadShells, useServerConfigs } from "~/state/entities";
import { environmentThreadShells } from "~/state/threads";
import { useEnvironmentsWithScope } from "~/state/session";
import { buildThreadRouteParams } from "~/threadRoutes";
import { useUiStateStore } from "~/uiStateStore";
import { AllProjectsIcon } from "./AllProjectsIcon";
import { useReadProjectSpace } from "./projectSpace";
import { GroupedTaskList, type TaskListView } from "./TaskList";
import { indexedTasks, taskPages, type IndexedTask, type TaskPage } from "./taskIndex";
import { useWorkspaceAction } from "./useWorkspaceAction";
import { openIndexedTask, showTaskDock, type TaskDockState } from "./workspace";

const taskPage = createEnvironmentRpcQueryAtomFamily(connectionAtomRuntime, {
  label: "project-space:task-index",
  tag: WS_METHODS.getProjectTaskIndex,
  idleTtlMs: 30_000,
  staleTimeMs: 0,
  // Watch quiet transitions while visible. A new token in a reply never refetches the list.
  refreshTrigger: ({ environmentId, input }) => {
    const ids = new Set(input.projectIds);
    return Atom.make((get) =>
      JSON.stringify(
        get(environmentThreadShells.quietThreadShellsAtom)
          .filter((t) => t.environmentId === environmentId && ids.has(t.projectId))
          .map((t) => [
            t.id,
            t.latestRun?.runId,
            t.latestRun?.status,
            t.runningSubagentCount,
            t.hasPendingApprovals,
            t.hasPendingUserInput,
            t.archivedAt,
          ]),
      ),
    );
  },
});

const taskPagesAtom = Atom.family((key: string) => {
  const pages = (JSON.parse(key) as TaskPage[]).map((target) => ({
    environmentId: target.environmentId,
    query: taskPage(target),
  }));
  return Atom.make((get) => pages.map((page) => ({ ...page, result: get(page.query) })));
});

export function AllProjectTasks({
  dock,
  view,
  renderHeader,
}: {
  dock: TaskDockState;
  view: TaskListView;
  renderHeader: (action: ReactNode) => ReactNode;
}) {
  const gt = useGT();
  const excluded = useUiStateStore((s) => s.sidebarExcludedEnvironmentIds);
  const projects = useSidebarProjectGroups(new Set(excluded)).flatMap((group) =>
    group.memberProjects.filter(isPickableProjectMember),
  );
  const keyed = new Map(
    projects.map((p) => [scopedProjectKey(scopeProjectRef(p.environmentId, p.id)), p]),
  );
  const configs = useServerConfigs();
  const eligible = projects.filter(
    (p) => configs.get(p.environmentId)?.environment.capabilities.projectTaskIndex,
  );
  const targets = taskPages(eligible.map((p) => scopeProjectRef(p.environmentId, p.id)));
  const pages = useAtomValue(taskPagesAtom(JSON.stringify(targets)));
  const pending = pages.some(({ result }) => result.waiting || result._tag === "Initial");
  const incomplete =
    eligible.length < projects.length || pages.some(({ result }) => result._tag === "Failure");
  const refresh = () => pages.forEach(({ query }) => appAtomRegistry.refresh(query));
  const loaded = pages.flatMap(({ environmentId, result }) => {
    const data = AsyncResult.getOrElse(result, () => null);
    return data && result._tag !== "Failure" ? [{ environmentId, data }] : [];
  });
  const rows = indexedTasks(dock.tab, keyed, loaded, useQuietThreadShells(), useHiddenThreadKeys());
  const more =
    dock.tab === "workers" &&
    loaded.some(({ data }) => data.some((project) => project.moreWorkers));
  const inspect = useReadProjectSpace();
  const operation = useWorkspaceAction();
  const navigate = useNavigate();
  const writable = useEnvironmentsWithScope(eligible, AuthOrchestrationOperateScope);
  const destinations = eligible.filter((project) => writable.has(project.environmentId));
  const renderAdd = (compact: boolean) =>
    !destinations.length ? null : (
      <Menu>
        <MenuTrigger
          render={
            <Button
              size={compact ? "icon-sm" : "icon-pill"}
              className={compact ? undefined : "size-10 sm:size-10"}
              variant={compact ? "ghost-muted" : "outline"}
              aria-label={
                compact
                  ? dock.tab === "mine"
                    ? gt`New task`
                    : gt`New worker task`
                  : dock.tab === "mine"
                    ? gt`Add task`
                    : gt`Assign work`
              }
              disabled={operation.busy}
            />
          }
        >
          <PlusIcon className={compact ? "size-4" : "size-5"} />
        </MenuTrigger>
        <MenuPopup align="end" side={compact ? "bottom" : "top"} className="max-w-80">
          {destinations.map((project) => {
            const ref = scopeProjectRef(project.environmentId, project.id);
            return (
              <MenuItem
                key={scopedProjectKey(ref)}
                onClick={() =>
                  void operation.run(async () => {
                    const space = await inspect(ref);
                    openIndexedTask(dock, ref, space);
                  })
                }
              >
                <ProjectFavicon defer project={project} className="size-4 shrink-0" />
                <span className="min-w-0">
                  <span className="block truncate">{project.title}</span>
                  <span className="block truncate text-xs text-muted-foreground" dir="auto">
                    {[project.environmentLabel, project.workspaceRoot].filter(Boolean).join(" · ")}
                  </span>
                </span>
              </MenuItem>
            );
          })}
        </MenuPopup>
      </Menu>
    );
  const open = async (row: IndexedTask) => {
    if (row.source.kind === "workers") {
      const thread = scopeThreadRef(row.ref.environmentId, row.source.threadId);
      if (window.matchMedia("(max-width: 1023px)").matches) showTaskDock(null);
      await navigate({ to: "/$environmentId/$threadId", params: buildThreadRouteParams(thread) });
      return;
    }
    const space = await inspect(row.ref);
    if (!openIndexedTask(dock, row.ref, space, row.source.taskId)) {
      refresh();
      throw new Error(gt`This task is no longer available. Refresh the list and try again.`);
    }
  };
  return (
    <>
      {renderHeader(renderAdd(true))}
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex items-center gap-2 px-4 py-1.5">
          <AllProjectsIcon className="size-4 shrink-0" />
          <select
            aria-label={gt`Project tasks`}
            className="h-7 min-w-0 flex-1 truncate rounded-md bg-transparent px-1 text-sm hover:bg-muted"
            value=""
            onChange={(event) => {
              const project = keyed.get(event.target.value);
              if (project)
                showTaskDock(scopeProjectRef(project.environmentId, project.id), dock.tab);
            }}
          >
            <option value="">{gt`All projects`}</option>
            {[...keyed].map(([key, project]) => (
              <option key={key} value={key}>
                {[project.title, project.environmentLabel, project.workspaceRoot]
                  .filter(Boolean)
                  .join(" · ")}
              </option>
            ))}
          </select>
          <Button
            size="icon-sm"
            variant="ghost-muted"
            aria-label={gt`Refresh`}
            onClick={refresh}
            disabled={pending}
          >
            <RefreshCwIcon className={pending ? "animate-spin" : ""} />
          </Button>
        </div>
        {incomplete && (
          <p role="status" className="px-5 py-2 text-sm text-muted-foreground">
            <T>Some projects are offline or need a newer server. Showing available tasks.</T>
          </p>
        )}
        {more && (
          <p role="status" className="px-5 py-2 text-sm text-muted-foreground">
            <T>Some older workers are hidden. Open a project to see more.</T>
          </p>
        )}
        {operation.error && (
          <p role="alert" className="px-5 py-2 text-sm text-destructive">
            {operation.error}
          </p>
        )}
        <div
          key={dock.tab}
          ref={view.restore}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-1 scrollbar-gutter-both"
          aria-busy={pending || operation.busy}
        >
          {!rows.length && pending ? (
            <p role="status" className="p-3 text-sm text-muted-foreground">
              <T>Loading tasks…</T>
            </p>
          ) : !rows.length ? (
            <p className="mx-auto mt-12 max-w-xs p-4 text-center text-sm text-muted-foreground">
              <T>Choose a project above to add a task or assign work.</T>
            </p>
          ) : (
            <GroupedTaskList
              view={view}
              afterFilter={renderAdd(false)}
              tasks={rows}
              onSelect={(row) => void operation.run(() => open(row))}
              subtitleFor={(row) => row.label}
              renderIcon={(row) => (
                <ProjectFavicon defer project={row.project} className="size-6 shrink-0" />
              )}
            />
          )}
        </div>
      </div>
    </>
  );
}
