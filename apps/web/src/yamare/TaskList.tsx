import {
  taskStatusGroups,
  DEFAULT_STATUS_GROUP_ORDER,
} from "@t3tools/client-runtime/yamare/task-status-groups";
import type { WorkerTask } from "@t3tools/client-runtime/yamare/worker-tasks";
import type { ProjectSpaceTask } from "@t3tools/contracts/projectSpace";
import { T, useGT } from "gt-react";
import { ChevronRightIcon, ListFilterIcon, PlusIcon, XIcon } from "lucide-react";
import type { ReactNode } from "react";
import { createStore, useStore } from "zustand";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { cn } from "~/lib/utils";
import { ProjectMark } from "./ProjectMark";

export function useStatusLabels() {
  const gt = useGT();
  const labels: Record<(typeof DEFAULT_STATUS_GROUP_ORDER)[number], string> = {
    "Needs You": gt`Needs You`,
    Failed: gt`Failed`,
    Blocked: gt`Blocked`,
    "In Review": gt`In Review`,
    "In Progress": gt`In Progress`,
    "To Do": gt`To Do`,
    Queued: gt`Queued`,
    "To Verify": gt`To Verify`,
    Idea: gt`Idea`,
    Done: gt`Done`,
    Cancelled: gt`Cancelled`,
  };
  return labels;
}

export type ListedTask = WorkerTask | ProjectSpaceTask;
export function isWorker(task: ListedTask): task is WorkerTask {
  return "row" in task;
}

// One per open dock and tab. Searches and selections never go to local storage or another project.
export function createTaskListView() {
  let top = 0;
  return {
    filters: createStore(() => ({
      filtering: false,
      text: "",
      status: "",
      open: {} as Readonly<Record<string, boolean>>,
      filteredOpen: {} as Readonly<Record<string, boolean>>,
      expanded: null as string | null,
    })),
    restore: (pane: HTMLDivElement | null) => {
      if (!pane) return;
      pane.scrollTop = top;
      return () => {
        top = pane.scrollTop;
      };
    },
  };
}

export type TaskListView = ReturnType<typeof createTaskListView>;

export function TaskList({
  projectName,
  view,
  tasks,
  onEdit,
  renderDetails,
  icon,
  modelLabel,
  renderActions,
  add,
}: {
  projectName: string;
  view: TaskListView;
  tasks: readonly ListedTask[];
  onEdit: (task: ProjectSpaceTask) => void;
  renderDetails: (worker: WorkerTask) => ReactNode;
  icon?: ReactNode;
  modelLabel?: (worker: WorkerTask) => string | null;
  renderActions?: (matching: readonly ListedTask[]) => ReactNode;
  add?: { label: string; run: () => void } | null;
}) {
  return (
    <GroupedTaskList
      view={view}
      tasks={tasks}
      renderIcon={() => icon ?? <ProjectMark name={projectName} large />}
      subtitleFor={(task) =>
        isWorker(task)
          ? modelLabel?.(task) || task.model || task.provider
          : task.description.split("\n")[0]
      }
      searchFor={(task) =>
        isWorker(task)
          ? [task.description, task.model, task.provider, task.result]
          : [task.description, task.evidence?.text, task.review?.text]
      }
      onSelect={(task) => {
        if (!isWorker(task)) onEdit(task);
      }}
      details={(task) => (isWorker(task) ? renderDetails(task) : null)}
      expandable={isWorker}
      childCount={(task) => (isWorker(task) ? task.row.childCount : 0)}
      renderActions={renderActions}
      add={add}
    />
  );
}

interface TaskRow {
  id: string;
  title: string;
  status: ListedTask["status"];
}

export function GroupedTaskList<Item extends TaskRow>({
  view,
  tasks,
  renderIcon,
  subtitleFor,
  searchFor,
  onSelect,
  expandable,
  childCount,
  afterFilter,
  details,
  renderActions,
  add,
}: {
  view: TaskListView;
  tasks: readonly Item[];
  renderIcon: (task: Item) => ReactNode;
  subtitleFor: (task: Item) => string | null | undefined;
  searchFor?: (task: Item) => readonly (string | undefined | null)[];
  onSelect: (task: Item) => void;
  expandable?: (task: Item) => boolean;
  childCount?: (task: Item) => number;
  afterFilter?: ReactNode;
  details?: (task: Item) => ReactNode;
  renderActions?: ((matching: readonly Item[]) => ReactNode) | undefined;
  add?: { label: string; run: () => void } | null | undefined;
}) {
  const gt = useGT();
  const { filtering, text, status, open, filteredOpen, expanded } = useStore(view.filters);
  const change = view.filters.setState;
  const labels = useStatusLabels();
  const query = text.trim().toLocaleLowerCase();
  const filtered = query.length > 0 || !!status;
  const matching = filtered
    ? tasks.filter((task) => {
        if (status && task.status !== status) return false;
        if (!query) return true;
        return [
          task.title,
          labels[task.status],
          subtitleFor(task),
          ...(searchFor?.(task) ?? []),
        ].some((value) => value?.toLocaleLowerCase().includes(query));
      })
    : tasks;
  const { groups } = taskStatusGroups({
    tasks: matching,
    open: filtered ? { done: true, cancelled: true, ...filteredOpen } : open,
    order: [],
    statuses: [],
    counts: new Map(),
    statusFilter: null,
  });
  function closeFilters() {
    change({ text: "", status: "", filteredOpen: {}, filtering: false });
  }
  return (
    <div className="flex min-h-full flex-col gap-2">
      {filtering && (
        <div
          className="sticky top-0 z-10 flex flex-wrap items-center gap-1.5 bg-background py-2"
          onKeyDown={(event) => {
            if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
            event.stopPropagation();
            event.preventDefault();
            closeFilters();
          }}
        >
          <Input
            autoFocus
            type="search"
            value={text}
            placeholder={gt`Find tasks`}
            aria-label={gt`Find tasks`}
            className="min-w-24 flex-1"
            onChange={(event) => change({ text: event.target.value })}
          />
          <select
            className="h-8 max-w-36 truncate rounded-lg border border-input bg-background px-1.5 text-sm"
            value={status}
            aria-label={gt`Filter by status`}
            onChange={(event) => change({ status: event.target.value })}
          >
            <option value="">{gt`All statuses`}</option>
            {DEFAULT_STATUS_GROUP_ORDER.filter(
              (key) => key === status || tasks.some((task) => task.status === key),
            ).map((key) => (
              <option key={key} value={key}>
                {labels[key]}
              </option>
            ))}
          </select>
          <Button
            size="icon-sm"
            variant="ghost-muted"
            aria-label={gt`Clear filters`}
            onClick={closeFilters}
          >
            <XIcon />
          </Button>
        </div>
      )}
      {!matching.length && (
        <p role="status" className="py-10 text-center text-sm text-muted-foreground">
          <T>No matching tasks</T>
        </p>
      )}
      {groups.map((group) => (
        <section key={group.key}>
          <button
            type="button"
            className="flex h-9 w-full items-center gap-1 rounded-lg px-2 text-sm text-muted-foreground hover:text-foreground"
            aria-expanded={group.open}
            onClick={() =>
              filtered
                ? change({ filteredOpen: { ...filteredOpen, [group.key]: !group.open } })
                : change({ open: { ...open, [group.key]: !group.open } })
            }
          >
            <span>{labels[group.title as ListedTask["status"]] ?? group.title}</span>
            <ChevronRightIcon className={cn("size-3.5", group.open && "rotate-90")} />
            <span className="ms-auto text-xs tabular-nums">{group.count}</span>
          </button>
          {group.open &&
            group.tasks.map((task) => {
              const worker = expandable?.(task) ?? false;
              const children = childCount?.(task) ?? 0;
              const viewing = worker && expanded === task.id;
              const subtitle = subtitleFor(task);
              return (
                <div key={task.id} className={cn("rounded-xl", viewing && "bg-muted/50")}>
                  <button
                    type="button"
                    aria-expanded={worker ? viewing : undefined}
                    className="flex w-full items-center gap-2.5 rounded-xl px-2 py-2.5 text-start hover:bg-muted/70"
                    onClick={() =>
                      worker ? change({ expanded: viewing ? null : task.id }) : onSelect(task)
                    }
                  >
                    {renderIcon(task)}
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 text-sm leading-5 text-foreground wrap-anywhere">
                        {task.title}
                      </span>
                      {subtitle && (
                        <span
                          className={cn(
                            "mt-0.5 block max-w-full truncate text-xs leading-4 text-muted-foreground",
                            worker && "w-fit rounded bg-muted px-1",
                          )}
                        >
                          {subtitle}
                        </span>
                      )}
                    </span>
                    {task.status === "Needs You" && (
                      <span aria-hidden className="size-2 rounded-full bg-warning" />
                    )}
                    {children > 0 && (
                      <span className="rounded-lg border px-2 py-0.5 text-xs text-muted-foreground">
                        {children}
                      </span>
                    )}
                  </button>
                  {viewing && details?.(task)}
                </div>
              );
            })}
        </section>
      ))}
      <div className="pointer-events-none sticky bottom-1 z-10 mt-auto flex flex-wrap items-center justify-end gap-2 pt-4 pb-1 [&>*]:pointer-events-auto">
        {renderActions?.(matching)}
        <Button
          type="button"
          size="icon-pill"
          variant={filtering ? "secondary" : "outline"}
          aria-label={gt`Filter tasks`}
          title={gt`Filter tasks`}
          aria-expanded={filtering}
          className="size-10 sm:size-10"
          onClick={() => (filtering ? closeFilters() : change({ filtering: true }))}
        >
          <ListFilterIcon className="size-5" />
        </Button>
        {afterFilter}
        {add && (
          <Button
            type="button"
            size="icon-pill"
            variant="outline"
            aria-label={add.label}
            title={add.label}
            className="size-10 sm:size-10"
            onClick={add.run}
          >
            <PlusIcon className="size-5" />
          </Button>
        )}
      </div>
    </div>
  );
}
