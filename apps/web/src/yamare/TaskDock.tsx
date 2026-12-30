import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  canDelegateTogether,
  linkedTask,
  untrackedWorkers,
  workerCheckIn,
  type WorkerTask,
} from "@t3tools/client-runtime/yamare/worker-tasks";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ProjectSpace } from "@t3tools/contracts/projectSpace";
import { T, useGT } from "gt-react";
import {
  BotIcon,
  CheckIcon,
  ClipboardCopyIcon,
  LayoutGridIcon,
  ListTodoIcon,
  Maximize2Icon,
  Minimize2Icon,
  MessageSquareTextIcon,
  PanelRightIcon,
  PlusIcon,
  RefreshCwIcon,
  Settings2Icon,
  SlidersHorizontalIcon,
  UserRoundIcon,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { useProject, useProjects } from "~/state/entities";
import { AllProjectTasks } from "./AllProjectTasks";
import { useLinkedThread } from "./useLinkedThread";
import { ProjectFavicon, type ProjectFaviconProject } from "~/components/ProjectFavicon";
import { TaskEditor, type TaskIntent } from "./TaskEditor";
import {
  createTaskListView,
  isWorker,
  TaskList,
  useStatusLabels,
  type ListedTask,
  type TaskListView,
} from "./TaskList";
import { WorkerDetails, WorkerRecords } from "./WorkerTasks";
import { useProjectActions, useProjectModels, useProjectSpace } from "./projectSpace";
import {
  markTaskEdited,
  setTaskEditor,
  revealWorkspaceChat,
  showAllTasks,
  showTaskDock,
  showWorkspaceDialog,
  type TaskDockState,
  type TaskTab,
} from "./workspace";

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

// A named assistant and a previous coordinator’s worker are outside the current thread family.
// Observe only the linked turns with open requests. Refresh on transitions, never on text deltas.
function DispatchListener({
  environmentId,
  threadId,
  refresh,
}: {
  environmentId: EnvironmentId;
  threadId: ThreadId;
  refresh: () => void;
}) {
  const turn = useLinkedThread(scopeThreadRef(environmentId, threadId))?.latestRun;
  const run = turn?.runId;
  const status = turn?.status;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reconcile persistent send receipts with a linked turn including when an editor is open
  useEffect(() => {
    if (run && status) refresh();
  }, [run, status, refresh]);
  return null;
}

export default function TaskDock({ dock }: { dock: TaskDockState }) {
  const gt = useGT();
  const project = useProject(dock.ref);
  const multiple = useProjects().filter((item) => !item.archivedAt).length > 1;
  const overview = !!dock.all && !dock.editor;
  const query = useProjectSpace(overview ? null : dock.ref);
  const [large, setLarge] = useState(false);
  const [views] = useState(() => ({ mine: createTaskListView(), workers: createTaskListView() }));
  const editing = dock.editor?.intent;
  const { canEdit, go } = useProjectActions(dock.ref.environmentId);
  const { presetsEnabled } = useProjectModels(dock.ref.environmentId, dock.ref.projectId);
  const chooseTab = (tab: TaskTab) => {
    if (dock.all) {
      if (dock.tab !== tab || editing) showAllTasks(dock.ref, tab);
      return;
    }
    if (dock.tab !== tab || editing) showTaskDock(dock.ref, tab);
    query.refresh();
  };
  const open = (id: ThreadId) => {
    revealWorkspaceChat(() => void go(id));
  };
  const setup = () => showWorkspaceDialog({ kind: "project", ref: dock.ref });
  const mine = dock.tab === "mine";
  const initial = dock.editor?.initial;
  const space =
    initial && (!query.data || initial.revision > query.data.revision) ? initial : query.data;
  const unavailable = !project || !query.data || !!query.error;
  const outstanding = new Set(
    space?.tasks.flatMap(({ dispatch, status, capture, threadId }) => {
      if (capture && threadId && status === "In Progress") return [threadId];
      if (
        !dispatch ||
        (status !== "In Progress" &&
          status !== "In Review" &&
          dispatch.attention !== "missing-worker")
      )
        return [];
      const target = dispatch.targetThreadId ?? dispatch.assignedThreadId;
      return target && dispatch.assignedThreadId
        ? [target]
        : target
          ? [target, dispatch.coordinatorThreadId]
          : [dispatch.coordinatorThreadId];
    }),
  );
  const newTask = () => {
    if (!mine && !space?.coordinatorThreadId)
      showWorkspaceDialog({ kind: "project", ref: dock.ref, setup: "choose" });
    else if (space) setTaskEditor(dock, mine ? { kind: "mine" } : { kind: "workers" }, space);
  };
  const edit = (intent: TaskIntent) => {
    if (space) setTaskEditor(dock, intent, space);
  };
  const tabClass =
    "flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2 text-sm text-muted-foreground hover:bg-muted/70 aria-pressed:bg-muted aria-pressed:text-foreground";
  const renderHeader = (action: ReactNode) => (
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
        {action ??
          (canEdit && space && !editing && (
            <IconAction label={mine ? gt`New task` : gt`New worker task`} onClick={newTask}>
              <PlusIcon />
            </IconAction>
          ))}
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
  );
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
      {!overview && renderHeader(null)}
      {overview ? (
        <AllProjectTasks dock={dock} view={views[dock.tab]} renderHeader={renderHeader} />
      ) : space && (editing || !unavailable) ? (
        <div className="flex min-h-0 flex-1 flex-col">
          {[...outstanding].map((threadId) => (
            <DispatchListener
              key={threadId}
              threadId={threadId}
              environmentId={dock.ref.environmentId}
              refresh={query.refresh}
            />
          ))}
          <div className="@container flex items-center gap-1 px-4 py-1.5">
            {multiple && !editing && (
              <IconAction
                label={gt`Show tasks from all projects`}
                onClick={() => showAllTasks(dock.ref, dock.tab)}
              >
                <LayoutGridIcon />
              </IconAction>
            )}
            {project && (
              <button
                type="button"
                className="flex min-w-0 items-center gap-2 rounded-md text-xs text-muted-foreground hover:text-foreground"
                onClick={setup}
              >
                <ProjectFavicon defer project={project} className="size-4 shrink-0" />
                <span className="truncate">{project.title}</span>
                <Settings2Icon className="size-3.5 shrink-0" />
              </button>
            )}
            <div className="ms-auto" />
            {canEdit && !editing && presetsEnabled && (
              <Button
                size="xs"
                variant="ghost-muted"
                aria-label={gt`Bots and workers`}
                onClick={() => showWorkspaceDialog({ kind: "agents", ref: dock.ref })}
              >
                <SlidersHorizontalIcon />
                <span className="hidden @min-[26rem]:inline">
                  <T>Bots and workers</T>
                </span>
                <span className="@min-[26rem]:hidden">
                  <T>Workers</T>
                </span>
              </Button>
            )}
            {space.coordinatorThreadId && (
              <Button
                size="xs"
                variant="ghost-muted"
                onClick={() => space.coordinatorThreadId && open(space.coordinatorThreadId)}
              >
                <MessageSquareTextIcon />
                <T>Coordinator</T>
              </Button>
            )}
            {!editing && (
              <IconAction label={gt`Refresh`} onClick={query.refresh}>
                <RefreshCwIcon />
              </IconAction>
            )}
          </div>
          <div
            key={dock.editor?.id ?? dock.tab}
            ref={dock.editor ? undefined : views[dock.tab].restore}
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-1"
          >
            {editing && unavailable && (
              <div role="alert" className="space-y-2 p-2 text-sm text-destructive">
                <p>{query.error ?? gt`Project unavailable`}</p>
                <Button variant="outline" onClick={query.refresh}>
                  <T>Retry</T>
                </Button>
              </div>
            )}
            {editing ? (
              <fieldset
                disabled={unavailable}
                className="min-w-0"
                onChangeCapture={() => markTaskEdited(dock, gt`Discard unsaved task changes?`)}
              >
                <TaskEditor
                  key={dock.editor?.id}
                  project={dock.ref}
                  space={space}
                  intent={editing}
                  close={() => setTaskEditor(dock, null, space)}
                  open={open}
                  edit={edit}
                  refresh={query.refresh}
                />
              </fieldset>
            ) : (
              project && (
                <TaskOverview
                  view={views[dock.tab]}
                  dock={dock}
                  space={space}
                  project={project}
                  open={open}
                  edit={edit}
                  canEdit={canEdit}
                  add={newTask}
                  refresh={query.refresh}
                />
              )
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
  view,
  dock,
  space,
  project,
  canEdit,
  edit,
  open,
  add,
  refresh,
}: {
  dock: TaskDockState;
  view: TaskListView;
  space: ProjectSpace;
  project: ProjectFaviconProject;
  canEdit: boolean;
  edit: (intent: TaskIntent) => void;
  open: (id: ThreadId) => void;
  add: () => void;
  refresh: () => void;
}) {
  const gt = useGT();
  const labels = useStatusLabels();
  const { entries, batchEnabled } = useProjectModels(dock.ref.environmentId, dock.ref.projectId);
  const name = project.title;
  const clipboard = useCopyToClipboard();
  const mine = dock.tab === "mine";
  const coordinator = space.coordinatorThreadId;
  const list = (workers: readonly WorkerTask[], loading: boolean) => {
    const present = new Set(workers.map((worker) => worker.threadId));
    const direct = mine
      ? []
      : space.tasks.flatMap((task) => {
          const target =
            task.dispatch?.targetThreadId ??
            (task.dispatch?.kind === "review" ? task.threadId : null);
          if (!target || task.dispatch?.coordinatorThreadId !== coordinator || present.has(target))
            return [];
          const bot = space.assistants.find((item) => item.threadId === target);
          // The public worker list and status brief must never include edits to the owner's notes.
          return [{ ...task, threadId: target, description: bot?.name ?? gt`Follow up` }];
        });
    const tasks = mine ? space.tasks : [...workers, ...direct];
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
    const copy = (matching: readonly ListedTask[]) => {
      const lines = matching.map((task) => {
        const result =
          "result" in task
            ? task.partial
              ? `${task.result}…`
              : task.result
            : [task.description, task.evidence?.text, task.review?.text]
                .filter(Boolean)
                .join("\n\n");
        return [
          `- [${labels[task.status]}] ${task.title}`,
          task.threadId && `  ${task.threadId}`,
          "reviewThreadId" in task && task.reviewThreadId && `  ${task.reviewThreadId}`,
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
      <TaskList
        view={view}
        projectName={name}
        icon={<ProjectFavicon defer project={project} className="size-6 shrink-0" />}
        modelLabel={(task) =>
          entries
            .find(({ instanceId }) => task.provider === instanceId)
            ?.models.find(({ slug }) => slug === task.model)?.name ?? null
        }
        add={canEdit ? { label: mine ? gt`Add task` : gt`Assign work`, run: add } : null}
        renderActions={(matching) => {
          const candidates =
            !mine && canEdit ? untrackedWorkers(matching.filter(isWorker), space.tasks) : [];
          const ready =
            mine && canEdit && coordinator && batchEnabled
              ? matching.flatMap((item) =>
                  !isWorker(item) && canDelegateTogether(item) ? [item.id] : [],
                )
              : [];
          return (
            <>
              {ready.length > 0 && (
                <Button
                  variant="outline"
                  size="xs-pill"
                  onClick={() => edit({ kind: "batch", ids: ready })}
                >
                  <T>Delegate…</T>
                </Button>
              )}
              {canEdit && coordinator && (
                <Button
                  variant="outline"
                  size="xs-pill"
                  className="me-auto"
                  disabled={!matching.length}
                  onClick={() =>
                    mine
                      ? edit({ kind: "handoff", ids: matching.map((row) => row.id) })
                      : edit({
                          kind: "checkin",
                          brief: workerCheckIn(
                            matching.map((task) =>
                              isWorker(task)
                                ? task
                                : {
                                    title: task.description,
                                    threadId: task.threadId,
                                    status: task.status,
                                  },
                            ),
                            dock.ref.environmentId,
                          ),
                        })
                  }
                >
                  {mine ? gt`Prepare handoff` : gt`Check in`}
                </Button>
              )}
              {candidates.length > 0 && (
                <Button
                  variant="outline"
                  size="xs-pill"
                  onClick={() => edit({ kind: "capture", workers: candidates })}
                >
                  <T>Track workers…</T>
                </Button>
              )}
              <Button
                size="icon-sm-pill"
                variant="outline"
                disabled={!matching.length}
                aria-label={clipboard.isCopied ? gt`Copied` : gt`Copy checkpoint`}
                title={clipboard.isCopied ? gt`Copied` : gt`Copy checkpoint`}
                onClick={() => copy(matching)}
              >
                {clipboard.isCopied ? <CheckIcon /> : <ClipboardCopyIcon />}
              </Button>
            </>
          );
        }}
        tasks={tasks}
        onEdit={(task) => {
          const saved = space.tasks.find((item) => item.id === task.id);
          if (saved) edit({ kind: "mine", task: saved });
        }}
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
                  : (source) => edit({ kind: "workers", worker: source, review: true, ...binding })
              }
              save={(source) =>
                edit({ kind: "mine", checkpoint: source, ...(from ? { task: from } : {}) })
              }
            />
          );
        }}
      />
    );
  };
  const tracking = space.tasks.some(
    (task) =>
      !!task.capture ||
      (task.dispatch &&
        task.dispatch.coordinatorThreadId === coordinator &&
        (!task.dispatch.delivered ||
          task.status === "In Progress" ||
          task.status === "In Review" ||
          !task.dispatch.assignedThreadId)),
  );
  return coordinator && (!mine || tracking) ? (
    <WorkerRecords
      coordinator={scopeThreadRef(dock.ref.environmentId, coordinator)}
      refreshOnDiscovery={tracking ? refresh : null}
    >
      {list}
    </WorkerRecords>
  ) : (
    list([], false)
  );
}
