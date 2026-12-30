import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { linkedTask, type WorkerTask } from "@t3tools/client-runtime/yamare/worker-tasks";
import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ProjectSpace } from "@t3tools/contracts/projectSpace";
import { T, useGT } from "gt-react";
import {
  BotIcon,
  CheckIcon,
  ClipboardCopyIcon,
  ListTodoIcon,
  Maximize2Icon,
  Minimize2Icon,
  PanelRightIcon,
  PlusIcon,
  Settings2Icon,
  UserRoundIcon,
} from "lucide-react";
import { useState, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { useProject } from "~/state/entities";
import { ProjectMark } from "./ProjectMark";
import { TaskEditor, type TaskIntent } from "./TaskEditor";
import { TaskList, useStatusLabels } from "./TaskList";
import { WorkerDetails, WorkerRecords } from "./WorkerTasks";
import { useProjectActions, useProjectSpace } from "./projectSpace";
import { showTaskDock, showWorkspaceDialog, type TaskDockState, type TaskTab } from "./workspace";

function IconAction({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <SharedTooltipTrigger
      label={label}
      render={
        <Button
          type="button"
          aria-label={label}
          size="icon-sm"
          variant="ghost-muted"
          onClick={onClick}
        />
      }
    >
      {children}
    </SharedTooltipTrigger>
  );
}

function close() {
  showTaskDock(null);
}

export default function TaskDock({ dock }: { dock: TaskDockState }) {
  const gt = useGT();
  const project = useProject(dock.ref);
  const query = useProjectSpace(dock.ref);
  const [large, setLarge] = useState(false);
  const [editing, setEditing] = useState<TaskIntent | null>(null);
  const { canEdit, go } = useProjectActions(dock.ref.environmentId);
  const chooseTab = (tab: TaskTab) => {
    query.refresh();
    setEditing(null);
    showTaskDock(dock.ref, tab);
  };
  const open = (id: ThreadId) => {
    if (window.matchMedia("(max-width: 1023px)").matches) close();
    void go(id);
  };
  const setup = () => showWorkspaceDialog({ kind: "project", ref: dock.ref });
  const mine = dock.tab === "mine";
  const space = query.data;
  const newTask = () => {
    if (!mine && !space?.coordinatorThreadId) setup();
    else setEditing(mine ? { kind: "mine" } : { kind: "workers" });
  };
  const edit = (intent: TaskIntent) => {
    showTaskDock(dock.ref, intent.kind === "handoff" ? "mine" : intent.kind);
    setEditing(intent);
  };
  const tabClass =
    "flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2 text-sm text-muted-foreground hover:bg-muted/70 aria-pressed:bg-muted aria-pressed:text-foreground";
  return (
    <aside
      aria-label={gt`Project tasks`}
      data-yamare-tasks={large ? "wide" : "normal"}
      className="flex h-dvh min-h-0 min-w-0 shrink-0 flex-col overflow-hidden border-s bg-background max-lg:fixed max-lg:inset-y-0 max-lg:end-0 max-lg:z-50 max-lg:w-full max-lg:max-w-md max-lg:shadow-2xl lg:w-(--yamare-dock-width)"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || event.defaultPrevented || editing) return;
        event.stopPropagation();
        close();
      }}
    >
      <header className="drag-region flex min-h-(--workspace-topbar-height) shrink-0 items-center gap-1 px-2 py-1.5 wco:pe-(--workspace-native-controls-inset) max-sm:mt-(--workspace-topbar-height)">
        <div className="flex flex-wrap items-center gap-0.5">
          <button
            type="button"
            className={tabClass}
            aria-pressed={mine}
            onClick={() => chooseTab("mine")}
          >
            <UserRoundIcon className="size-4" />
            <T>My tasks</T>
          </button>
          <button
            type="button"
            className={tabClass}
            aria-pressed={!mine}
            onClick={() => chooseTab("workers")}
          >
            <BotIcon className="size-4" />
            <T>Worker tasks</T>
          </button>
          {canEdit && space && !editing && (
            <IconAction label={mine ? gt`New task` : gt`New worker task`} onClick={newTask}>
              <PlusIcon />
            </IconAction>
          )}
        </div>
        <div className="ms-auto flex">
          <div className="hidden lg:block">
            <IconAction
              label={large ? gt`Narrow tasks` : gt`Expand tasks`}
              onClick={() => setLarge(!large)}
            >
              {large ? <Minimize2Icon /> : <Maximize2Icon />}
            </IconAction>
          </div>
          <IconAction label={gt`Close tasks`} onClick={close}>
            <PanelRightIcon />
          </IconAction>
        </div>
      </header>
      {project && space && !query.error ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex items-center gap-1 px-4 py-1.5">
            <button
              type="button"
              className="flex min-w-0 items-center gap-2 rounded-md text-xs text-muted-foreground hover:text-foreground"
              onClick={setup}
            >
              <ProjectMark name={project.title} />
              <span className="truncate">{project.title}</span>
              <Settings2Icon className="size-3.5 shrink-0" />
            </button>
            {space.coordinatorThreadId && (
              <Button
                className="ms-auto"
                size="xs"
                variant="ghost-muted"
                onClick={() => space.coordinatorThreadId && open(space.coordinatorThreadId)}
              >
                <BotIcon />
                <T>Coordinator</T>
              </Button>
            )}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-1">
            {editing ? (
              <TaskEditor
                key={editing.kind}
                project={dock.ref}
                space={space}
                intent={editing}
                close={() => setEditing(null)}
                open={open}
                edit={edit}
                refresh={query.refresh}
              />
            ) : (
              <TaskOverview
                dock={dock}
                space={space}
                name={project.title}
                open={open}
                edit={edit}
                canEdit={canEdit}
                add={newTask}
                refresh={query.refresh}
              />
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-3 p-5 text-sm text-muted-foreground">
          <p role="status">
            {query.error ?? (project ? gt`Loading tasks…` : gt`Project unavailable`)}
          </p>
          {query.error && (
            <Button variant="outline" onClick={query.refresh}>
              <T>Retry</T>
            </Button>
          )}
        </div>
      )}
    </aside>
  );
}

function TaskOverview({
  dock,
  space,
  name,
  canEdit,
  edit,
  open,
  add,
  refresh,
}: {
  dock: TaskDockState;
  space: ProjectSpace;
  name: string;
  canEdit: boolean;
  edit: (intent: TaskIntent) => void;
  open: (id: ThreadId) => void;
  add: () => void;
  refresh: () => void;
}) {
  const gt = useGT();
  const labels = useStatusLabels();
  const clipboard = useCopyToClipboard();
  const mine = dock.tab === "mine";
  const coordinator = space.coordinatorThreadId;
  const list = (workers: readonly WorkerTask[], loading: boolean) => {
    const tasks = mine ? space.tasks : workers;
    if (!tasks.length) {
      return (
        <div className="mx-auto mt-12 flex max-w-xs flex-col items-center gap-3 px-4 text-center">
          {mine ? (
            <ListTodoIcon className="size-6 text-muted-foreground" />
          ) : (
            <BotIcon className="size-6 text-muted-foreground" />
          )}
          <h3 className="text-sm font-medium">{mine ? gt`Your tasks` : gt`Worker tasks`}</h3>
          <p role="status" className="text-sm leading-relaxed text-muted-foreground">
            {loading
              ? gt`Checking for workers…`
              : mine
                ? gt`Keep notes and next steps here. You choose which tasks to share with the coordinator.`
                : coordinator
                  ? gt`Ask the coordinator to delegate work in chat, or send a task here. Follow the workers and answer their questions as they go.`
                  : gt`Set up a coordinator to delegate tasks and collect results in one conversation.`}
          </p>
          {canEdit && !loading && (
            <Button size="sm" variant="outline" onClick={add}>
              <PlusIcon />
              {mine ? gt`Add a task` : coordinator ? gt`Delegate a task` : gt`Set up coordinator`}
            </Button>
          )}
        </div>
      );
    }
    const copy = () => {
      const lines = tasks.map((task) => {
        const result =
          "result" in task
            ? task.result
            : [task.description, task.evidence?.text, task.review?.text]
                .filter(Boolean)
                .join("\n\n");
        return [
          `- [${labels[task.status]}] ${task.title}`,
          task.threadId && `  ${task.threadId}`,
          result && `  ${result.trim().replaceAll("\n", "\n  ")}`,
        ]
          .filter(Boolean)
          .join("\n");
      });
      clipboard.copyToClipboard(
        [
          `# ${name} · ${mine ? gt`My tasks` : gt`Worker tasks`}`,
          new Date().toISOString(),
          ...lines,
        ].join("\n\n"),
        undefined,
      );
    };
    return (
      <>
        {mine && (
          <div className="mb-1 flex flex-wrap items-center justify-between gap-1">
            {canEdit && coordinator && (
              <Button variant="outline" size="xs" onClick={() => edit({ kind: "handoff" })}>
                <T>Prepare handoff</T>
              </Button>
            )}
            <Button size="xs" variant="ghost-muted" onClick={refresh}>
              <T>Refresh</T>
            </Button>
          </div>
        )}
        <TaskList
          projectName={name}
          tasks={tasks}
          onEdit={(task) => edit({ kind: "mine", task })}
          renderDetails={(worker) => {
            const from = linkedTask(space.tasks, worker.threadId);
            const binding = from ? { from } : {};
            return (
              <WorkerDetails
                worker={worker}
                environmentId={dock.ref.environmentId}
                canEdit={canEdit}
                open={open}
                hasCheckpoint={!!from}
                followUp={() => edit({ kind: "workers", worker, ...binding })}
                review={
                  from && from.reviewThreadId === worker.threadId
                    ? null
                    : (source) =>
                        edit({ kind: "workers", worker: source, review: true, ...binding })
                }
                save={(source) =>
                  edit({ kind: "mine", checkpoint: source, ...(from ? { task: from } : {}) })
                }
              />
            );
          }}
        />
        <div className="sticky bottom-1 flex justify-end">
          <Button size="xs-pill" variant="outline" onClick={copy}>
            {clipboard.isCopied ? <CheckIcon /> : <ClipboardCopyIcon />}
            {clipboard.isCopied ? gt`Copied` : gt`Copy checkpoint`}
          </Button>
        </div>
      </>
    );
  };
  return !mine && coordinator ? (
    <WorkerRecords
      coordinator={scopeThreadRef(dock.ref.environmentId, coordinator)}
      refreshOnDiscovery={
        space.tasks.some(
          (task) =>
            task.dispatch &&
            (!task.dispatch.delivered ||
              (task.dispatch.kind === "delegate" && !task.threadId) ||
              (task.dispatch.kind === "review" && !task.reviewThreadId)),
        )
          ? refresh
          : null
      }
    >
      {list}
    </WorkerRecords>
  ) : (
    list([], false)
  );
}
