import {
  taskStatusGroups,
  DEFAULT_STATUS_GROUP_ORDER,
} from "@t3tools/client-runtime/yamare/task-status-groups";
import type { WorkerTask } from "@t3tools/client-runtime/yamare/worker-tasks";
import type { ProjectSpaceTask } from "@t3tools/contracts/projectSpace";
import { T, useGT } from "gt-react";
import { ChevronRightIcon, ListFilterIcon, PlusIcon, XIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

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

export function TaskList({
  projectName,
  tasks,
  onEdit,
  renderDetails,
  icon,
  modelLabel,
  renderActions,
  add,
}: {
  projectName: string;
  tasks: readonly ListedTask[];
  onEdit: (task: ProjectSpaceTask) => void;
  renderDetails: (worker: WorkerTask) => ReactNode;
  icon?: ReactNode;
  modelLabel?: (worker: WorkerTask) => string | null;
  renderActions?: (matching: readonly ListedTask[]) => ReactNode;
  add?: { label: string; run: () => void } | null;
}) {
  const gt = useGT();
  const [filtering, setFiltering] = useState(false);
  const [text, setText] = useState("");
  const [status, setStatus] = useState("");
  const [open, setOpen] = useState<Readonly<Record<string, boolean>>>({});
  const [filteredOpen, setFilteredOpen] = useState<Readonly<Record<string, boolean>>>({});
  const [expanded, setExpanded] = useState<string | null>(null);
  const labels = useStatusLabels();
  const subtitleFor = (task: ListedTask) =>
    isWorker(task)
      ? modelLabel?.(task) || task.model || task.provider
      : task.description.split("\n")[0];
  const query = text.trim().toLocaleLowerCase();
  const filtered = query.length > 0 || !!status;
  const matching = filtered
    ? tasks.filter((task) => {
        if (status && task.status !== status) return false;
        if (!query) return true;
        const evidence = isWorker(task)
          ? [task.model, task.provider, task.result]
          : [task.evidence?.text, task.review?.text];
        return [
          task.title,
          task.description,
          labels[task.status],
          subtitleFor(task),
          ...evidence,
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
    setText("");
    setStatus("");
    setFilteredOpen({});
    setFiltering(false);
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
            onChange={(event) => setText(event.target.value)}
          />
          <select
            className="h-8 max-w-36 truncate rounded-lg border border-input bg-background px-1.5 text-sm"
            value={status}
            aria-label={gt`Filter by status`}
            onChange={(event) => setStatus(event.target.value)}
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
                ? setFilteredOpen({ ...filteredOpen, [group.key]: !group.open })
                : setOpen({ ...open, [group.key]: !group.open })
            }
          >
            <span>{labels[group.title as ListedTask["status"]] ?? group.title}</span>
            <ChevronRightIcon className={cn("size-3.5", group.open && "rotate-90")} />
            <span className="ms-auto text-xs tabular-nums">{group.count}</span>
          </button>
          {group.open &&
            group.tasks.map((task) => {
              const worker = isWorker(task);
              const viewing = worker && expanded === task.id;
              const subtitle = subtitleFor(task);
              return (
                <div key={task.id} className={cn("rounded-xl", viewing && "bg-muted/50")}>
                  <button
                    type="button"
                    aria-expanded={worker ? viewing : undefined}
                    className="flex w-full items-center gap-2.5 rounded-xl px-2 py-2.5 text-start hover:bg-muted/70"
                    onClick={() => (worker ? setExpanded(viewing ? null : task.id) : onEdit(task))}
                  >
                    {icon ?? <ProjectMark name={projectName} large />}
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
                    {worker && task.row.childCount > 0 && (
                      <span className="rounded-lg border px-2 py-0.5 text-xs text-muted-foreground">
                        {task.row.childCount}
                      </span>
                    )}
                  </button>
                  {viewing && renderDetails(task)}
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
          onClick={() => (filtering ? closeFilters() : setFiltering(true))}
        >
          <ListFilterIcon className="size-5" />
        </Button>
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
