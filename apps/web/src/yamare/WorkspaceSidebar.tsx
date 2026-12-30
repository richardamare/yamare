import {
  scopedProjectKey,
  scopeProjectRef,
  scopedThreadKey,
} from "@t3tools/client-runtime/environment";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedProjectRef, ScopedThreadRef } from "@t3tools/contracts/environment";
import { T, useGT } from "gt-react";
import { EllipsisIcon, ListTodoIcon, PlusIcon, Settings2Icon } from "lucide-react";
import { useState } from "react";

import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "~/components/ui/menu";
import { SidebarMenuButton, useSidebar } from "~/components/ui/sidebar";
import type { SidebarProjectSnapshot } from "~/sidebarProjectGrouping";
import { useThreadShell } from "~/state/entities";
import { AllProjectsIcon } from "./AllProjectsIcon";
import { BotMark } from "./ProjectMark";
import { ProjectFavicon } from "~/components/ProjectFavicon";
import { groupIconFallbacks } from "@t3tools/client-runtime/state/project-grouping";
import { SidebarProjectRow } from "./SidebarProjectRow";
import { SidebarSectionHeader, SidebarSectionHeaderAction } from "./SidebarSectionHeader";
import { useCompactComposerChat } from "./compactComposer";
import { useProjectActions, useProjectSpace } from "./projectSpace";
import { SIDEBAR_ACTION_BUTTON } from "./sidebarMetrics";
import { selectWorkspace, showTaskDock, showWorkspaceDialog, useWorkspace } from "./workspace";

type Group = SidebarProjectSnapshot;

const projectRefFor = (group: Group, current: ScopedProjectRef | null) =>
  group.memberProjectRefs.find(
    (ref) => current && scopedProjectKey(current) === scopedProjectKey(ref),
  ) ?? scopeProjectRef(group.environmentId, group.id);

export function WorkspaceSidebar({
  groups,
  selected,
  route,
  primary,
  onScope,
  onNewThread,
  onSettings,
}: {
  groups: readonly Group[];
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
  const currentThread = useThreadShell(route);
  const current =
    currentThread && scopeProjectRef(currentThread.environmentId, currentThread.projectId);
  const active =
    selected.length === 1
      ? selected[0]
      : (groups.find(
          (group) =>
            current &&
            group.memberProjectRefs.some(
              (ref) => scopedProjectKey(ref) === scopedProjectKey(current),
            ),
        ) ?? (groups.length === 1 ? groups[0] : undefined));
  const activeRef = active ? projectRefFor(active, current) : null;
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
    showTaskDock(ref);
  }
  const visible = groups.filter((group, index) => showAll || index < 5 || group === active);
  const tasksLabel = (
    <>
      <ListTodoIcon aria-hidden className="size-4 text-(--sidebar-icon-color)" />
      <T>Tasks</T>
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
              closeMobile();
              onScope([group.projectKey]);
              selectWorkspace(target);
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
          closeMobile={closeMobile}
        />
      )}
    </section>
  );
}

function Bots({
  project,
  route,
  closeMobile,
}: {
  project: ScopedProjectRef;
  route: ScopedThreadRef | null;
  closeMobile: () => void;
}) {
  const gt = useGT();
  const [expanded, setExpanded] = useState(true);
  const { data: space, error, refresh } = useProjectSpace(project);
  useCompactComposerChat(
    route &&
      route.environmentId === project.environmentId &&
      (route.threadId === space?.coordinatorThreadId ||
        space?.assistants.some((role) => role.threadId === route.threadId))
      ? scopedThreadKey(route)
      : null,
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
          <div key={threadId ?? "setup"} className="group/bot relative">
            <SidebarMenuButton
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
