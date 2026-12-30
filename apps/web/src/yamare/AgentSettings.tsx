import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ProjectWorkerPreset } from "@t3tools/contracts/projectSpace";
import { T, useGT, useMessages } from "gt-react";
import {
  ArrowUpRightIcon,
  ChevronRightIcon,
  LayersIcon,
  MessageSquareTextIcon,
  PlusIcon,
} from "lucide-react";
import { useState, type ReactNode } from "react";

import { resolveRuntimeModeOption } from "~/components/chat/runtimeModeConfig";
import { Button } from "~/components/ui/button";
import {
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogTitle,
} from "~/components/ui/dialog";
import { useQuietThreadShells } from "~/state/entities";
import { EditorDialog } from "./EditorDialog";
import { modelLabel, type ModelGroup } from "./ModelField";
import { BotMark, ProjectMark } from "./ProjectMark";
import { BotEditor } from "./ProjectEditor";
import { WorkerPresetsEditor } from "./WorkerPresetsEditor";
import type { EditorProps } from "./WorkspaceDialog";
import { useProjectActions, useProjectModels } from "./projectSpace";
import {
  revealWorkspaceChat,
  showWorkspaceDialog,
  startDelegation,
  type AssignmentChoice,
} from "./workspace";

function RoleRow({
  icon,
  name,
  summary,
  label,
  action,
  edit,
  disabled,
}: {
  icon: ReactNode;
  name: string;
  summary: string;
  label: string;
  edit: () => void;
  disabled: boolean;
  action?: ReactNode;
}) {
  return (
    <li className="flex items-center gap-1">
      <button
        type="button"
        className="group flex min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-2 text-start hover:bg-muted/70 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:opacity-60"
        aria-label={label}
        disabled={disabled}
        onClick={edit}
      >
        <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-muted/65">
          {icon}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{name}</span>
          <span className="block text-xs text-muted-foreground wrap-anywhere">{summary}</span>
        </span>
        <ChevronRightIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
      </button>
      {action}
    </li>
  );
}

function useConversationLabel(entries: readonly ModelGroup[]) {
  const gt = useGT();
  const m = useMessages();
  return (thread: EnvironmentThreadShell | undefined) => {
    if (!thread) return gt`Open the conversation to see its settings.`;
    if (thread.archivedAt) return gt`Archived`;
    return [
      modelLabel(entries, thread.modelSelection),
      resolveRuntimeModeOption(thread.runtimeMode, m).label,
      ...(thread.interactionMode === "plan" ? [gt`Plan`] : []),
    ].join(" · ");
  };
}

type Editor = { kind: "bot"; threadId: ThreadId } | { kind: "preset"; id?: string };

export function AgentSettings(props: EditorProps) {
  const { project, title, space, problem, close } = props;
  const gt = useGT();
  const m = useMessages();
  const [editor, setEditor] = useState<Editor | null>(null);
  const { entries, presetsEnabled } = useProjectModels(project.environmentId, project.projectId);
  const describe = useConversationLabel(entries);
  const actions = useProjectActions(project.environmentId);
  const threads = useQuietThreadShells();
  // Only inspect the sidebar's existing metadata. Opening settings must not hydrate every chat.
  const threadOf = (threadId: ThreadId) =>
    threads.find(
      (thread) =>
        thread.id === threadId &&
        thread.environmentId === project.environmentId &&
        thread.projectId === project.projectId,
    );
  const leaveEditor = () => setEditor(null);
  if (editor?.kind === "bot")
    return <BotEditor {...props} close={leaveEditor} threadId={editor.threadId} />;
  if (editor?.kind === "preset")
    return <WorkerPresetsEditor {...props} close={leaveEditor} id={editor.id} />;
  const disabled = !!problem || !actions.canEdit;
  const coordinator = space.coordinatorThreadId;
  const editProject = () => showWorkspaceDialog({ kind: "project", ref: project, setup: "choose" });
  function open(threadId: ThreadId, name: string) {
    return (
      <Button
        size="icon-sm"
        variant="ghost-muted"
        disabled={!!problem}
        aria-label={gt`Open ${{ name }}`}
        onClick={() => {
          close();
          revealWorkspaceChat(() => void actions.go(threadId));
        }}
      >
        <ArrowUpRightIcon />
      </Button>
    );
  }
  function delegate(choice: AssignmentChoice) {
    close();
    startDelegation(project, space, choice);
  }
  function presetRow(preset: ProjectWorkerPreset) {
    return (
      <RoleRow
        key={preset.id}
        icon={<LayersIcon aria-hidden className="size-4 text-muted-foreground" />}
        name={preset.name}
        label={gt`Edit worker preset ${{ name: preset.name }}`}
        summary={[
          modelLabel(entries, preset),
          preset.runtimeMode
            ? resolveRuntimeModeOption(preset.runtimeMode, m).label
            : gt`Inherit from coordinator`,
          ...(preset.interactionMode === "plan" ? [gt`Plan`] : []),
          preset.isolation === "worktree" ? gt`New worktree` : gt`Shared folder`,
        ].join(" · ")}
        disabled={disabled}
        edit={() => setEditor({ kind: "preset", id: preset.id })}
        action={
          coordinator &&
          actions.canEdit && (
            <Button
              size="xs"
              variant="ghost-muted"
              aria-label={gt`Assign a task to ${{ name: preset.name }}`}
              disabled={disabled}
              onClick={() => delegate({ kind: "preset", id: preset.id })}
            >
              <T>Assign</T>
            </Button>
          )
        }
      />
    );
  }
  return (
    <EditorDialog close={close}>
      <DialogHeader>
        <DialogTitle>
          <T>Bots and workers</T>
        </DialogTitle>
        <DialogDescription>
          <span className="flex min-w-0 items-center gap-2">
            <ProjectMark name={title} />
            <span className="truncate">{title}</span>
          </span>
        </DialogDescription>
      </DialogHeader>
      <DialogPanel>
        {problem}
        <ul className="mb-4 border-b pb-3">
          <RoleRow
            icon={<MessageSquareTextIcon aria-hidden className="size-4" />}
            name={coordinator ? gt`Coordinator` : gt`Set up coordinator`}
            label={gt`Project instructions`}
            disabled={!!problem}
            summary={
              coordinator
                ? describe(threadOf(coordinator))
                : gt`Choose a conversation to delegate work from.`
            }
            edit={editProject}
            action={coordinator && open(coordinator, gt`Coordinator`)}
          />
        </ul>
        <p className="mb-4 text-xs leading-relaxed text-muted-foreground">
          <T>You can delegate directly in chat. Bots and presets are optional.</T>
        </p>
        <section>
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">
              <T>Bots</T>
            </h3>
            {actions.canEdit && (
              <Button
                size="xs"
                variant="outline"
                disabled={disabled}
                onClick={() => showWorkspaceDialog({ kind: "bot", ref: project })}
              >
                <PlusIcon />
                <T>New bot</T>
              </Button>
            )}
          </div>
          <p className="mt-1 mb-2 text-xs leading-relaxed text-muted-foreground">
            <T>Each bot keeps one conversation. Use it when earlier decisions matter.</T>
          </p>
          <ul className="divide-y divide-border/60">
            {space.assistants.map(({ threadId, name, color }) => (
              <RoleRow
                key={threadId}
                icon={<BotMark color={color} />}
                name={name}
                label={gt`Edit ${{ name }}`}
                disabled={disabled}
                summary={describe(threadOf(threadId))}
                edit={() => setEditor({ kind: "bot", threadId })}
                action={open(threadId, name)}
              />
            ))}
          </ul>
        </section>
        {presetsEnabled && (
          <section className="mt-4 border-t pt-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">
                <T>Worker presets</T>
              </h3>
              {actions.canEdit && (
                <Button
                  size="xs"
                  variant="outline"
                  disabled={disabled}
                  onClick={() => setEditor({ kind: "preset" })}
                >
                  <PlusIcon />
                  <T>New preset</T>
                </Button>
              )}
            </div>
            <p className="mt-1 mb-2 text-xs leading-relaxed text-muted-foreground">
              <T>
                Each task starts a fresh conversation with the shared project brief. Choose a preset
                when delegating. Saving it starts no work.
              </T>
            </p>
            <ul className="divide-y divide-border/60">{space.workerPresets?.map(presetRow)}</ul>
            {!coordinator && (
              <p className="mt-2 text-xs text-muted-foreground">
                <T>Set up a coordinator before sending work.</T>
              </p>
            )}
          </section>
        )}
      </DialogPanel>
      <DialogFooter>
        <Button variant="outline" onClick={close}>
          <T>Close</T>
        </Button>
      </DialogFooter>
    </EditorDialog>
  );
}
