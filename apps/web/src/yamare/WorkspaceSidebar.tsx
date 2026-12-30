import {
  scopedProjectKey,
  scopeProjectRef,
  scopeThreadRef,
} from "@t3tools/client-runtime/environment";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedProjectRef, ScopedThreadRef } from "@t3tools/contracts/environment";
import { T, useGT } from "gt-react";
import { EllipsisIcon, ListTodoIcon, PlusIcon, Settings2Icon } from "lucide-react";
import { useState } from "react";
import type { ContextMenuSource } from "@t3tools/contracts/ipc";

import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "~/components/ui/menu";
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
import { selectWorkspace, showTaskDock, showWorkspaceDialog, useWorkspace } from "./workspace";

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
  const attention =
    space?.tasks.filter(({ status }) => status === "Needs You" || status === "To Verify").length ??
    0;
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
  const visible = groups.filter((group, index) => showAll || index < 5 || group === active);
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
      {!dock && !activeRef && groups.length > 0 ? (
        <Menu>
          <MenuTrigger render={<SidebarMenuButton />}>{tasksLabel}</MenuTrigger>
          <MenuPopup align="start">
            {groups.map((group) => (
              <MenuItem key={group.projectKey} onClick={() => tasks(projectRefFor(group, current))}>
                <ProjectFavicon
                  defer
                  project={group}
                  fallbackProjects={groupIconFallbacks(group.memberProjects, group)}
                  className="pointer-events-none size-4 shrink-0"
                />
                {group.displayName}
              </MenuItem>
            ))}
          </MenuPopup>
        </Menu>
      ) : (
        <SidebarMenuButton
          isActive={dock !== null}
          aria-expanded={dock !== null}
          aria-description={
            attention ? gt`Needs You and To Verify: ${{ count: attention }}` : undefined
          }
          onClick={() => (dock ? showTaskDock(null) : activeRef ? tasks(activeRef) : add())}
        >
          {tasksLabel}
        </SidebarMenuButton>
      )}
      <div className="mt-1.5">
        <SidebarSectionHeader
          title={gt`Projects`}
          open={expanded}
          onToggle={() => setExpanded(!expanded)}
          action={
            primary && (
              <SidebarSectionHeaderAction label={gt`New project`} onClick={add}>
                <PlusIcon />
              </SidebarSectionHeaderAction>
            )
          }
        />
      </div>
      {expanded && (
        <>
          <SidebarMenuButton isActive={selected.length === 0} onClick={() => onScope([])}>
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
              <SidebarProjectRow
                key={group.projectKey}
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
      {activeRef && (
        <Bots
          key={scopedProjectKey(activeRef)}
          project={activeRef}
          route={route}
          shelf={shelf}
          onThreadMenu={onThreadMenu}
          revealActiveBot={revealActiveBot}
          closeMobile={closeMobile}
        />
      )}
    </section>
  );
}

function Bots({
  shelf,
  onThreadMenu,
  revealActiveBot,
  project,
  route,
  closeMobile,
}: {
  project: ScopedProjectRef;
  shelf: WorkspaceShelf;
  onThreadMenu: OpenThreadMenu;
  revealActiveBot: ((row: HTMLElement | null) => (() => void) | undefined) | undefined;
  route: ScopedThreadRef | null;
  closeMobile: () => void;
}) {
  const gt = useGT();
  const { botsOpen: expanded, setBotsOpen: setExpanded, space, error, refresh } = shelf;
  const actions = useProjectActions(project.environmentId);
  const edit = (assistant?: ThreadId) => {
    closeMobile();
    showWorkspaceDialog(
      assistant
        ? { kind: "bot", ref: project, threadId: assistant }
        : { kind: "project", ref: project },
    );
  };
  return (
    <div className="mt-1.5 flex flex-col gap-0.5">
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
      {expanded && error && (
        <SidebarMenuButton title={error} onClick={refresh}>
          <T>Retry loading bots</T>
        </SidebarMenuButton>
      )}
      {expanded &&
        space &&
        [
          { threadId: space.coordinatorThreadId, color: "orange", name: gt`Coordinator` },
          ...space.assistants,
        ].map(({ threadId, color, name }, index) => (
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
                  keyboard
                    ? { x: rect.left, y: rect.bottom }
                    : { x: event.clientX, y: event.clientY },
                  keyboard ? "keyboard" : "mouse",
                );
              }}
              isActive={
                route?.environmentId === project.environmentId && route.threadId === threadId
              }
              onClick={() => {
                closeMobile();
                if (threadId) void actions.go(threadId);
                else edit();
              }}
            >
              <BotMark color={color} />
              <span className="min-w-0 flex-1 truncate pe-6">
                {threadId ? name : gt`Set up coordinator`}
              </span>
            </SidebarMenuButton>
            <SharedTooltipTrigger
              label={index === 0 ? gt`Project instructions` : gt`Edit ${{ name }}`}
              render={
                <button
                  type="button"
                  className={`${SIDEBAR_ACTION_BUTTON} absolute end-2 top-1.5 opacity-0 focus-visible:opacity-100 group-hover/bot:opacity-100 pointer-coarse:opacity-100`}
                  aria-label={index === 0 ? gt`Project instructions` : gt`Edit ${{ name }}`}
                  onClick={() => edit(index > 0 && threadId ? threadId : undefined)}
                />
              }
            >
              <Settings2Icon />
            </SharedTooltipTrigger>
          </div>
        ))}
    </div>
  );
}
