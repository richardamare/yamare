import { scopedProjectKey, scopeProjectRef } from "@t3tools/client-runtime/environment";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { T, useGT } from "gt-react";
import { BookOpenIcon, BotIcon, PlusIcon, Settings2Icon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { useQuietThreadShellSelector } from "~/state/entities";
import { useEnvironmentScope } from "~/state/session";
import { BotMark } from "./ProjectMark";
import { useIsCompactComposerChat } from "./compactComposer";
import { useProjectSpace } from "./projectSpace";
import { showWorkspaceDialog, startDelegation, useWorkspace } from "./workspace";

export function ProjectConversationStart({
  thread,
  children,
}: {
  thread: ScopedThreadRef | null;
  children: ReactNode;
}) {
  if (!thread) return children;
  return <RoleStart thread={thread}>{children}</RoleStart>;
}

function RoleStart({ thread, children }: { thread: ScopedThreadRef; children: ReactNode }) {
  const gt = useGT();
  const role = useIsCompactComposerChat(thread.environmentId, thread.threadId);
  const projectId = useQuietThreadShellSelector(
    role ? thread : null,
    (shell) => shell?.projectId ?? null,
  );
  const ref = projectId && scopeProjectRef(thread.environmentId, projectId);
  const { data: space, error } = useProjectSpace(ref);
  const dock = useWorkspace((state) => state.dock);
  const canEdit = useEnvironmentScope(thread.environmentId, AuthOrchestrationOperateScope);
  if (!ref || !space || error || !role) return children;
  const coordinator = space.coordinatorThreadId === thread.threadId;
  const bot = space.assistants.find((item) => item.threadId === thread.threadId);
  if (!coordinator && !bot) return children;
  const canDelegate =
    coordinator &&
    !(
      dock &&
      scopedProjectKey(dock.ref) === scopedProjectKey(ref) &&
      dock.tab === "workers" &&
      (dock.editor || !space.tasks.length)
    );
  return (
    <section className="flex max-h-full w-full max-w-[25rem] flex-col items-center overflow-y-auto scrollbar-gutter-both px-4 py-4 text-center">
      <BotMark color={bot?.color ?? "orange"} large />
      <h2 className="mt-3 max-w-full text-lg font-semibold tracking-tight text-balance wrap-anywhere">
        {bot?.name ?? gt`What should we tackle first?`}
      </h2>
      <p className="mt-1.5 text-sm leading-relaxed text-balance text-muted-foreground">
        {bot
          ? gt`This conversation uses the bot’s role and your shared project context.`
          : gt`Describe the goal. The coordinator can split work across agents and bring decisions back here.`}
      </p>
      {canEdit && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          {canDelegate && (
            <Button variant="outline" size="sm" onClick={() => startDelegation(ref, space)}>
              <BotIcon />
              <T>Delegate a task</T>
            </Button>
          )}
          {bot ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => showWorkspaceDialog({ kind: "bot", ref, threadId: thread.threadId })}
            >
              <Settings2Icon />
              {gt`Edit ${{ name: bot.name }}`}
            </Button>
          ) : (
            <Button
              variant="outline"
              size="sm"
              onClick={() => showWorkspaceDialog({ kind: "bot", ref })}
            >
              <PlusIcon />
              <T>Add a bot</T>
            </Button>
          )}
          <Button
            variant="ghost-muted"
            size="sm"
            onClick={() => showWorkspaceDialog({ kind: "project", ref })}
          >
            <BookOpenIcon />
            <T>Project instructions</T>
          </Button>
        </div>
      )}
    </section>
  );
}
