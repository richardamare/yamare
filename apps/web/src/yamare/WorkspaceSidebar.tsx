import {
  scopedProjectKey,
  scopedThreadKey,
  scopeProjectRef,
  scopeThreadRef,
} from "@t3tools/client-runtime/environment";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedProjectRef, ScopedThreadRef } from "@t3tools/contracts/environment";
import { T, useGT } from "gt-react";
import {
  EllipsisIcon,
  CircleCheckIcon,
  ListTodoIcon,
  MessageSquareTextIcon,
  PlusIcon,
  Settings2Icon,
} from "lucide-react";
import { Fragment, useState } from "react";
import type { ContextMenuSource } from "@t3tools/contracts/ipc";

import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import {
  hasUnseenCompletion,
  resolveThreadListRowStatus,
} from "@t3tools/client-runtime/state/thread-status";
import { useQuietThreadShellSelector, useQuietThreadShell } from "~/state/entities";
import { resolveThreadLastVisitedAt } from "~/components/Sidebar.logic";
import { useUiStateStore } from "~/uiStateStore";
import { MenuItem } from "~/components/ui/menu";
import { SidebarMenuButton, useSidebar } from "~/components/ui/sidebar";
import type { SidebarProjectSnapshot } from "~/sidebarProjectGrouping";
import { AllProjectsIcon } from "./AllProjectsIcon";
import { BotMark } from "./ProjectMark";
import { ProjectFavicon } from "~/components/ProjectFavicon";
import { groupIconFallbacks } from "@t3tools/client-runtime/state/project-grouping";
import { SidebarProjectRow } from "./SidebarProjectRow";
import { SidebarSectionHeader, SidebarSectionHeaderAction } from "./SidebarSectionHeader";
import { projectRefFor, type WorkspaceShelf } from "./workspaceShelf";
import { useProjectActions } from "./projectSpace";
import { SIDEBAR_ACTION_BUTTON } from "./sidebarMetrics";
import {
  selectWorkspace,
  revealWorkspaceChat,
  showAllTasks,
  showTaskDock,
  showWorkspaceDialog,
  useWorkspace,
} from "./workspace";

type Group = SidebarProjectSnapshot;

type OpenThreadMenu = (
  thread: ScopedThreadRef,
  position: { x: number; y: number },
  source: ContextMenuSource,
) => void;

export function WorkspaceSidebar({
  groups,
  shelf,
  onThreadMenu,
  revealActiveBot,
  selected,
  route,
  primary,
  onScope,
  onNewThread,
  onSettings,
}: {
  groups: readonly Group[];
  shelf: WorkspaceShelf;
  onThreadMenu: OpenThreadMenu;
  revealActiveBot: ((row: HTMLElement | null) => (() => void) | undefined) | undefined;
  selected: readonly Group[];
  route: ScopedThreadRef | null;
  primary: EnvironmentId | null;
  onScope: (keys: readonly string[]) => void;
  onNewThread: (group: Group) => void;
  onSettings: (group: Group, ref: ScopedProjectRef) => void;
}) {
  const gt = useGT();
  const { isMobile, setOpenMobile } = useSidebar();
  const [expanded, setExpanded] = useState(true);
  const [showAll, setShowAll] = useState(false);
  const dock = useWorkspace((state) => state.dock);
  const { current, active, activeRef, space } = shelf;
  const multiple = groups.length > 1 || (groups[0]?.memberProjects.length ?? 0) > 1;
  const overview = selected.length === 0 && multiple;
  const anchor = activeRef ?? (groups[0] && projectRefFor(groups[0], current));
  const attention = overview
    ? 0
    : (space?.tasks.filter(({ status }) => status === "Needs You" || status === "To Verify")
        .length ?? 0);
  const closeMobile = () => {
    if (isMobile) setOpenMobile(false);
  };
  function add() {
    if (!primary) return;
    closeMobile();
    showWorkspaceDialog({ kind: "new", environmentId: primary });
  }
  function tasks(ref: ScopedProjectRef) {
    closeMobile();
    showTaskDock(
      ref,
      activeRef && scopedProjectKey(ref) === scopedProjectKey(activeRef) && attention
        ? "mine"
        : "workers",
    );
  }
  const visible = groups.filter(
    (group, index) => showAll || index < 5 || group.projectKey === active?.projectKey,
  );
  const roles = (section: "coordinator" | "bots") =>
    activeRef && (
      <ProjectRoles
        key={scopedProjectKey(activeRef) + section}
        section={section}
        project={activeRef}
        route={route}
        shelf={shelf}
        onThreadMenu={onThreadMenu}
        revealActiveBot={revealActiveBot}
        closeMobile={closeMobile}
      />
    );
  const tasksLabel = (
    <>
      <ListTodoIcon aria-hidden className="size-4 text-(--sidebar-icon-color)" />
      <T>Tasks</T>
      {attention > 0 && (
        <span
          className="ms-auto rounded-md border border-sidebar-border bg-background/50 px-1.5 py-px text-xs font-medium tabular-nums text-sidebar-muted-foreground"
          aria-hidden
        >
          {attention}
        </span>
      )}
    </>
  );
  return (
    <section
      data-yamare-shelf=""
      className="mb-1 flex min-w-0 flex-col gap-0.5"
      aria-label={gt`Project workspace`}
    >
      <SidebarMenuButton
        isActive={dock !== null}
        aria-expanded={dock !== null}
        aria-description={
          attention ? gt`Needs You and To Verify: ${{ count: attention }}` : undefined
        }
        onClick={() => {
          if (dock) return showTaskDock(null);
          if (overview && anchor) {
            closeMobile();
            showAllTasks(anchor, "mine");
          } else if (activeRef) tasks(activeRef);
          else add();
        }}
      >
        {tasksLabel}
      </SidebarMenuButton>
      <div className="mt-1.5">
        <SidebarSectionHeader
          title={gt`Projects`}
          open={expanded}
          onToggle={() => setExpanded(!expanded)}
          action={
            <>
              {activeRef && (
                <SidebarSectionHeaderAction
                  label={gt`Bots and workers`}
                  onClick={() => {
                    closeMobile();
                    showWorkspaceDialog({ kind: "agents", ref: activeRef });
                  }}
                >
                  <Settings2Icon />
                </SidebarSectionHeaderAction>
              )}
              {primary && (
                <SidebarSectionHeaderAction label={gt`New project`} onClick={add}>
                  <PlusIcon />
                </SidebarSectionHeaderAction>
              )}
            </>
          }
        />
      </div>
      {expanded && (
        <>
          <SidebarMenuButton
            isActive={selected.length === 0}
            onClick={() => {
              if (dock && multiple) showAllTasks(dock.ref, dock.tab, () => onScope([]));
              else onScope([]);
            }}
          >
            <AllProjectsIcon className="size-4" />
            <T>All projects</T>
          </SidebarMenuButton>
          {visible.map((group) => {
            const ref = projectRefFor(group, current);
            const open = (target: ScopedProjectRef) => {
              selectWorkspace(target, () => {
                closeMobile();
                onScope([group.projectKey]);
              });
            };
            return (
              <Fragment key={group.projectKey}>
                <SidebarProjectRow
                  label={group.displayName}
                  icon={
                    <ProjectFavicon
                      defer
                      project={group}
                      fallbackProjects={groupIconFallbacks(group.memberProjects, group)}
                      className="pointer-events-none size-4 shrink-0"
                    />
                  }
                  isActive={selected.some((item) => item.projectKey === group.projectKey)}
                  newChatLabel={gt`New thread in ${{ project: group.displayName }}`}
                  onSelect={() => open(ref)}
                  onNewChat={() => onNewThread(group)}
                  menuLabel={gt`Options for ${{ project: group.displayName }}`}
                  menuItems={
                    <>
                      <MenuItem
                        onClick={() => {
                          closeMobile();
                          showWorkspaceDialog({ kind: "project", ref });
                        }}
                      >
                        <T>Instructions and knowledge</T>
                      </MenuItem>
                      <MenuItem onClick={() => tasks(ref)}>
                        <T>Project tasks</T>
                      </MenuItem>
                      <MenuItem
                        onClick={() => {
                          closeMobile();
                          showWorkspaceDialog({ kind: "agents", ref });
                        }}
                      >
                        <T>Bots and workers</T>
                      </MenuItem>
                      <MenuItem onClick={() => onSettings(group, ref)}>
                        <T>Project settings</T>
                      </MenuItem>
                      {group.memberProjects.length > 1 &&
                        group.memberProjects.map((member) => (
                          <MenuItem
                            key={member.physicalProjectKey}
                            onClick={() => open(scopeProjectRef(member.environmentId, member.id))}
                          >
                            {member.environmentLabel} · {member.workspaceRoot}
                          </MenuItem>
                        ))}
                    </>
                  }
                />
                {group === active && (
                  <div className="ms-4 flex min-w-0 flex-col border-s border-sidebar-border ps-1">
                    {roles("coordinator")}
                  </div>
                )}
              </Fragment>
            );
          })}
          {(visible.length < groups.length || showAll) && (
            <SidebarMenuButton onClick={() => setShowAll(!showAll)}>
              <EllipsisIcon aria-hidden className="size-4" />
              {showAll ? gt`Show less` : gt`More`}
            </SidebarMenuButton>
          )}
        </>
      )}
      {!expanded && roles("coordinator")}
      {!!space?.assistants.length && roles("bots")}
    </section>
  );
}

function RoleCompletion({ threadRef }: { threadRef: ScopedThreadRef }) {
  const gt = useGT();
  const shell = useQuietThreadShell(threadRef);
  const key = scopedThreadKey(threadRef);
  const local = useUiStateStore((state) => state.threadLastVisitedAtById[key]);
  if (
    !shell ||
    resolveThreadListRowStatus(shell) !== "ready" ||
    !hasUnseenCompletion({
      ...shell,
      lastVisitedAt: resolveThreadLastVisitedAt(shell.lastVisitedAt, local),
    })
  )
    return null;
  return (
    <span
      className="pointer-events-none absolute end-2 top-1/2 -translate-y-1/2 text-success-foreground group-hover/bot:invisible group-focus-within/bot:invisible pointer-coarse:end-8"
      role="status"
    >
      <CircleCheckIcon aria-hidden className="size-3.5" />
      <span className="sr-only">{gt({ context: "thread status" })`Done`}</span>
    </span>
  );
}

function ProjectRoles({
  section,
  shelf,
  onThreadMenu,
  revealActiveBot,
  project,
  route,
  closeMobile,
}: {
  section: "coordinator" | "bots";
  project: ScopedProjectRef;
  shelf: WorkspaceShelf;
  onThreadMenu: OpenThreadMenu;
  revealActiveBot: ((row: HTMLElement | null) => (() => void) | undefined) | undefined;
  route: ScopedThreadRef | null;
  closeMobile: () => void;
}) {
  const gt = useGT();
  const { botsOpen: expanded, setBotsOpen: setExpanded, space, error, refresh } = shelf;
  const leadTitle = useQuietThreadShellSelector(
    section === "coordinator" && space?.coordinatorThreadId
      ? scopeThreadRef(project.environmentId, space.coordinatorThreadId)
      : null,
    (thread) => (thread?.projectId === project.projectId ? thread.title : null),
  );
  const actions = useProjectActions(project.environmentId);
  const edit = (assistant?: ThreadId) => {
    closeMobile();
    showWorkspaceDialog(
      assistant
        ? { kind: "bot", ref: project, threadId: assistant }
        : { kind: "project", ref: project },
    );
  };
  function row(
    threadId: ThreadId | null,
    name: string,
    color: string,
    coordinator: boolean,
    custom = false,
  ) {
    return (
      <div
        key={threadId ?? "setup"}
        className="group/bot relative"
        ref={
          route?.environmentId === project.environmentId && route.threadId === threadId
            ? revealActiveBot
            : undefined
        }
      >
        <SidebarMenuButton
          onContextMenu={(event) => {
            if (!threadId) return;
            event.preventDefault();
            const keyboard = event.clientX === 0 && event.clientY === 0;
            const rect = event.currentTarget.getBoundingClientRect();
            onThreadMenu(
              scopeThreadRef(project.environmentId, threadId),
              keyboard ? { x: rect.left, y: rect.bottom } : { x: event.clientX, y: event.clientY },
              keyboard ? "keyboard" : "mouse",
            );
          }}
          isActive={route?.environmentId === project.environmentId && route.threadId === threadId}
          onClick={() => {
            closeMobile();
            if (threadId) revealWorkspaceChat(() => void actions.go(threadId));
            else
              showWorkspaceDialog({
                kind: "project",
                ref: project,
                setup: "choose",
                ...(route?.environmentId === project.environmentId
                  ? { suggestedCoordinator: route.threadId }
                  : {}),
              });
          }}
        >
          {coordinator ? (
            <MessageSquareTextIcon aria-hidden className="size-4 text-(--sidebar-icon-color)" />
          ) : (
            <BotMark color={color} />
          )}
          <span className="flex min-w-0 flex-1 items-baseline gap-1.5 pe-6">
            <span className="truncate">{threadId ? name : gt`Set up coordinator`}</span>
            {custom && (
              <span className="shrink-0 max-w-1/2 truncate text-xs text-sidebar-muted-foreground">
                <T>Coordinator</T>
              </span>
            )}
          </span>
        </SidebarMenuButton>
        {threadId && <RoleCompletion threadRef={scopeThreadRef(project.environmentId, threadId)} />}
        <SharedTooltipTrigger
          label={coordinator ? gt`Project instructions` : gt`Edit ${{ name }}`}
          render={
            <button
              type="button"
              className={`${SIDEBAR_ACTION_BUTTON} absolute end-2 top-1.5 opacity-0 focus-visible:opacity-100 group-hover/bot:opacity-100 pointer-coarse:opacity-100`}
              aria-label={coordinator ? gt`Project instructions` : gt`Edit ${{ name }}`}
              onClick={() => edit(!coordinator && threadId ? threadId : undefined)}
            />
          }
        >
          <Settings2Icon />
        </SharedTooltipTrigger>
      </div>
    );
  }
  if (section === "coordinator") {
    if (error)
      return (
        <SidebarMenuButton title={error} onClick={refresh}>
          <T>Retry loading bots</T>
        </SidebarMenuButton>
      );
    const label = gt`Coordinator`;
    const custom = leadTitle && !leadTitle.startsWith(label + " · ") && leadTitle !== label;
    return space
      ? row(space.coordinatorThreadId, custom ? leadTitle : label, "orange", true, !!custom)
      : null;
  }
  return (
    <div className="mt-1.5 flex flex-col gap-0.5">
      {!!space?.assistants.length && (
        <SidebarSectionHeader
          title={gt`Bots`}
          open={expanded}
          onToggle={() => setExpanded(!expanded)}
          action={
            actions.canEdit && (
              <SidebarSectionHeaderAction
                label={gt`New bot`}
                onClick={() => {
                  closeMobile();
                  showWorkspaceDialog({ kind: "bot", ref: project });
                }}
              >
                <PlusIcon />
              </SidebarSectionHeaderAction>
            )
          }
        />
      )}
      {expanded &&
        space?.assistants.map(({ threadId, name, color }) => row(threadId, name, color, false))}
    </div>
  );
}
