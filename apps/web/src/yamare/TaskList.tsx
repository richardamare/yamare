import {
  taskStatusGroups,
  type DEFAULT_STATUS_GROUP_ORDER,
} from "@t3tools/client-runtime/yamare/task-status-groups";
import type { WorkerTask } from "@t3tools/client-runtime/yamare/worker-tasks";
import type { ProjectSpaceTask } from "@t3tools/contracts/projectSpace";
import { useGT } from "gt-react";
import { ChevronRightIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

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
function isWorker(task: ListedTask): task is WorkerTask {
  return "row" in task;
}

export function TaskList({
  projectName,
  tasks,
  onEdit,
  renderDetails,
}: {
  projectName: string;
  tasks: readonly ListedTask[];
  onEdit: (task: ProjectSpaceTask) => void;
  renderDetails: (worker: WorkerTask) => ReactNode;
}) {
  const [open, setOpen] = useState<Readonly<Record<string, boolean>>>({});
  const [expanded, setExpanded] = useState<string | null>(null);
  const labels = useStatusLabels();
  const { groups } = taskStatusGroups({
    tasks,
    open,
    order: [],
    statuses: [],
    counts: new Map(),
    statusFilter: null,
  });
  return (
    <div className="space-y-2 pb-12">
      {groups.map((group) => (
        <section key={group.key}>
          <button
            type="button"
            className="flex h-9 w-full items-center gap-1 rounded-lg px-2 text-sm text-muted-foreground hover:text-foreground"
            aria-expanded={group.open}
            onClick={() => setOpen({ ...open, [group.key]: !group.open })}
          >
            <span>{labels[group.title as ListedTask["status"]] ?? group.title}</span>
            <ChevronRightIcon className={cn("size-3.5", group.open && "rotate-90")} />
            <span className="ms-auto text-xs tabular-nums">{group.count}</span>
          </button>
          {group.open &&
            group.tasks.map((task) => {
              const worker = isWorker(task);
              const viewing = worker && expanded === task.id;
              const subtitle = worker
                ? task.model || task.provider
                : task.description.split("\n")[0];
              return (
                <div key={task.id} className={cn("rounded-xl", viewing && "bg-muted/50")}>
                  <button
                    type="button"
                    aria-expanded={worker ? viewing : undefined}
                    className="flex w-full items-center gap-2.5 rounded-xl px-2 py-2.5 text-start hover:bg-muted/70"
                    onClick={() => (worker ? setExpanded(viewing ? null : task.id) : onEdit(task))}
                  >
                    <ProjectMark name={projectName} large />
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
    </div>
  );
}
