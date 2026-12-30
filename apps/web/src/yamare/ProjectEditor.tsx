import { scopedProjectKey } from "@t3tools/client-runtime/environment";
import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedProjectRef } from "@t3tools/contracts/environment";
import {
  PROJECT_SPACE_ASSISTANT_INSTRUCTIONS_MAX_CHARS,
  PROJECT_SPACE_INSTRUCTIONS_MAX_CHARS,
  PROJECT_SPACE_MAX_ASSISTANTS,
  type ProjectSpaceAssistant,
} from "@t3tools/contracts/projectSpace";
import { T, useGT } from "gt-react";
import { useId, useState } from "react";

import { Button } from "~/components/ui/button";
import {
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogTitle,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Textarea } from "~/components/ui/textarea";
import { useNewThreadHandler } from "~/hooks/useHandleNewThread";
import { useSidebarProjectGroups } from "~/hooks/useSidebarProjectGroups";
import { cn } from "~/lib/utils";
import { useQuietThreadShells } from "~/state/entities";
import { useUiStateStore } from "~/uiStateStore";
import { RoleStarters } from "./RoleStarters";
import {
  ConversationAccess,
  ConversationSettings,
  useConversationAccess,
} from "./ConversationControls";
import { useRoleThread } from "./useLinkedThread";
import { EditorDialog } from "./EditorDialog";
import { sameBot, sameProjectSettings } from "./editorSnapshot";
import { KnowledgeEditor, validKnowledge } from "./KnowledgeEditor";
import { ModelField, SELECT_STYLE, useModelChoice } from "./ModelField";
import { BOT_COLORS, BotMark, ProjectMark } from "./ProjectMark";
import type { EditorProps } from "./WorkspaceDialog";
import { useProjectActions } from "./projectSpace";
import { revealWorkspaceChat } from "./workspace";

function useOpenProjectChat(project: ScopedProjectRef) {
  const groups = useSidebarProjectGroups();
  const group = groups.find((candidate) =>
    candidate.memberProjectRefs.some((ref) => scopedProjectKey(ref) === scopedProjectKey(project)),
  );
  return (open: () => Promise<void>) =>
    revealWorkspaceChat(() => {
      if (group) useUiStateStore.getState().setSidebarProjectScopeKeys([group.projectKey]);
      return open();
    }, project);
}

function useRoleConversations(project: ScopedProjectRef, space: EditorProps["space"]) {
  return useQuietThreadShells().filter(
    (thread) =>
      thread.environmentId === project.environmentId &&
      thread.projectId === project.projectId &&
      !thread.archivedAt &&
      thread.lineage.relationshipToParent !== "subagent" &&
      !thread.delegatedFrom &&
      !space.assistants.some(({ threadId }) => thread.id === threadId),
  );
}

function SaveError({ error, stale }: { error: string | null; stale: boolean }) {
  if (!stale && !error) return null;
  return (
    <p role="alert" className="text-sm text-destructive">
      {stale ? (
        <T>
          This project changed while you were editing. Copy your changes and reopen it to see the
          latest version.
        </T>
      ) : (
        error
      )}
    </p>
  );
}

export function ProjectEditor({
  project,
  space,
  title,
  operation,
  problem,
  close,
  reading,
  setReading,
  suggestedCoordinator,
  setup,
}: EditorProps & {
  reading: boolean;
  setReading: (reading: boolean) => void;
  suggestedCoordinator: ThreadId | undefined;
  setup: "start" | "choose" | undefined;
}) {
  const gt = useGT();
  const openChat = useOpenProjectChat(project);
  const actions = useProjectActions(project.environmentId);
  const currentCoordinator = useRoleThread(project, space.coordinatorThreadId);
  const model = useModelChoice(project, currentCoordinator && currentCoordinator.modelSelection);
  const access = useConversationAccess(project, model, currentCoordinator?.runtimeMode);
  const openDraft = useNewThreadHandler();
  // Compare the revision we actually edited, even after an unrelated task refreshes the query.
  const [base] = useState(space);
  const instructionsId = useId();
  const roleId = useId();
  const [role, setRole] = useState(base.coordinatorInstructions ?? "");
  const [instructions, setInstructions] = useState(base.instructions);
  const [knowledge, setKnowledge] = useState(base.knowledge);
  const threads = useRoleConversations(project, space);
  const [initialCoordinator] = useState<ThreadId | "new" | "none" | "archived">(
    () =>
      base.coordinatorThreadId ??
      (base.archivedCoordinatorThreadId
        ? "archived"
        : (threads.find((thread) => thread.id === suggestedCoordinator)?.id ??
          (setup ? "new" : "none"))),
  );
  const [coordinator, setCoordinator] = useState<ThreadId | "new" | "none" | "archived">(
    initialCoordinator,
  );
  const canStartChat =
    setup === "start" && !base.coordinatorThreadId && !base.archivedCoordinatorThreadId;
  const firstChat = canStartChat && !threads.length && coordinator === "new";
  const starting = coordinator === "new" || (canStartChat && coordinator === "none");
  const pickedSettings = model.picked || access.picked !== null;
  const invalidSettings = starting && (model.selection ? !access.selected : pickedSettings);
  const stale = !sameProjectSettings(base, space);
  const dirty =
    coordinator !== initialCoordinator ||
    knowledge !== base.knowledge ||
    instructions !== base.instructions ||
    role !== (base.coordinatorInstructions ?? "") ||
    (starting && pickedSettings);
  const selectedThread = threads.find((thread) => thread.id === coordinator);
  const adopting = !!selectedThread && selectedThread.id !== base.coordinatorThreadId;
  const creating = coordinator === "new" && model.selection !== null;
  const missingReplacement =
    coordinator === "new"
      ? !creating && !!base.coordinatorThreadId
      : coordinator !== "none" &&
        coordinator !== "archived" &&
        coordinator !== base.coordinatorThreadId &&
        !selectedThread;
  const busy = operation.busy || reading;
  const save = async (ordinary = false) => {
    if (missingReplacement || invalidSettings || problem || stale) return;
    const content = {
      ...space,
      instructions: instructions.trim(),
      coordinatorInstructions: role.trim(),
      knowledge: knowledge.map((doc) => ({ ...doc, title: doc.title.trim() })),
      coordinatorThreadId:
        ordinary || coordinator === "new" || coordinator === "none" || coordinator === "archived"
          ? null
          : coordinator,
    };
    let id = content.coordinatorThreadId;
    if (!ordinary && creating && model.selection) {
      if (!access.selected) return;
      const firstTitle = gt`Coordinator · ${{ project: title }}`;
      const used = new Set(threads.map((thread) => thread.title));
      let conversation = firstTitle;
      for (let index = 2; used.has(conversation); index++)
        conversation = `${firstTitle} (${index})`;
      id = await actions.createConversation(
        space,
        "coordinator",
        conversation,
        model.selection,
        (threadId) => ({ ...content, coordinatorThreadId: threadId }),
        access.selected.mode,
      );
    } else {
      await actions.update(space, content, coordinator === "none");
    }
    close();
    if (id === null) {
      if (!ordinary && setup !== "start") return;
      await openChat(async () => {
        await openDraft(project, {
          environmentSelection: "manual",
          ...(starting && model.selection && access.selected
            ? {
                initialSettings: {
                  modelSelection: model.selection,
                  runtimeMode: access.selected.mode,
                },
              }
            : {}),
        });
      });
    } else {
      const threadId = id;
      await openChat(() => actions.go(threadId));
    }
  };
  return (
    <EditorDialog busy={busy} dirty={dirty} close={close}>
      <DialogHeader>
        <DialogTitle>
          <span className="flex items-center gap-2 pe-4">
            <ProjectMark name={title} large />
            <span className="truncate">{title}</span>
          </span>
        </DialogTitle>
        <DialogDescription>
          <T>
            Use one main thread for decisions and delegation. You can also start with regular
            threads and choose a coordinator later.
          </T>
        </DialogDescription>
      </DialogHeader>
      <DialogPanel>
        {problem}
        <fieldset className="space-y-5" disabled={!actions.canEdit || busy}>
          <div className={cn("grid gap-3", !firstChat && "sm:grid-cols-2")}>
            {!firstChat && (
              <label
                className={cn(
                  "grid min-w-0 content-start gap-1.5 text-sm font-medium",
                  !starting && "sm:col-span-2",
                )}
              >
                <T>Coordinator</T>
                <select
                  aria-label={gt`Coordinator conversation`}
                  className={SELECT_STYLE}
                  value={coordinator}
                  onChange={(event) => {
                    const value = event.target.value;
                    setCoordinator(
                      threads.find((thread) => thread.id === value)?.id ??
                        (value === "new" || value === "archived" ? value : "none"),
                    );
                  }}
                >
                  <option value="new">{gt`New conversation`}</option>
                  {base.archivedCoordinatorThreadId && (
                    <option value="archived">{gt`Keep archived coordinator`}</option>
                  )}
                  {base.coordinatorThreadId &&
                    !threads.some(({ id }) => id === base.coordinatorThreadId) && (
                      <option value={base.coordinatorThreadId}>{gt`Current coordinator`}</option>
                    )}
                  {threads.map((thread) => (
                    <option key={thread.id} value={thread.id}>
                      {thread.title}
                    </option>
                  ))}
                  <option value="none">{gt`Set up later`}</option>
                </select>
              </label>
            )}
            {starting && (
              <ModelField {...model} label={canStartChat ? gt`Model` : gt`Coordinator model`} />
            )}
          </div>
          {starting && model.selection && <ConversationAccess access={access} />}
          {adopting && (
            <p className="text-xs text-muted-foreground">
              <T>
                This thread keeps its messages, model and permissions. It becomes the main
                conversation for this project.
              </T>
            </p>
          )}
          {selectedThread && (
            <ConversationSettings
              thread={selectedThread}
              entries={model.entries}
              canOpen={!dirty && selectedThread.id === base.coordinatorThreadId}
            />
          )}
          {space.tasks.length > 0 &&
            coordinator !== "none" &&
            coordinator !== "archived" &&
            coordinator !== base.coordinatorThreadId && (
              <p className="text-xs text-muted-foreground">
                <T>
                  Personal notes stay private. After saving, choose Prepare handoff in My tasks to
                  share selected decisions.
                </T>
              </p>
            )}
          <div className="grid gap-1.5 text-sm font-medium">
            <div className="flex min-h-6 flex-wrap items-center justify-between gap-1">
              <label htmlFor={roleId}>
                <T>Coordinator instructions</T>
              </label>
              {actions.canEdit && !role.trim() && (
                <Button
                  type="button"
                  size="xs"
                  variant="ghost-muted"
                  onClick={() =>
                    setRole(
                      gt`As coordinator, keep decisions in this conversation. When I ask for parallel work, give each worker one outcome and clear acceptance criteria. Use separate Git worktrees for parallel edits. Keep the requested models. Ask a fresh reviewer to check substantial changes. Report decisions first, then evidence, blockers and next steps. Keep unanswered questions visible and leave final acceptance to me.`,
                    )
                  }
                >
                  <T>Use coordinator template</T>
                </Button>
              )}
            </div>
            <Textarea
              id={roleId}
              value={role}
              maxLength={PROJECT_SPACE_ASSISTANT_INSTRUCTIONS_MAX_CHARS}
              rows={role ? 4 : 2}
              aria-label={gt`Coordinator instructions`}
              placeholder={gt`Only the coordinator receives these instructions.`}
              onChange={(event) => setRole(event.target.value)}
            />
          </div>
          <div className="grid gap-1.5 text-sm font-medium">
            <label htmlFor={instructionsId}>
              <T>Project instructions</T>
            </label>
            <p className="text-xs font-normal text-muted-foreground">
              <T>
                Every conversation and worker in this project receives these instructions and the
                project knowledge.
              </T>
            </p>
            <Textarea
              id={instructionsId}
              value={instructions}
              maxLength={PROJECT_SPACE_INSTRUCTIONS_MAX_CHARS}
              rows={4}
              aria-label={gt`Project instructions`}
              placeholder={gt`What are we building? When should agents delegate, ask for a decision, or verify work?`}
              onChange={(event) => setInstructions(event.target.value)}
            />
          </div>
          <KnowledgeEditor docs={knowledge} onChange={setKnowledge} onReading={setReading} />
        </fieldset>
        <SaveError error={operation.error} stale={stale && !operation.busy} />
      </DialogPanel>
      <DialogFooter>
        {actions.canEdit && canStartChat && creating && (
          <Button
            type="button"
            className="me-auto"
            variant="outline"
            disabled={busy || stale || !!problem || !access.selected || !validKnowledge(knowledge)}
            onClick={() => void operation.run(() => save(true))}
          >
            <T>Start a regular chat</T>
          </Button>
        )}
        <Button type="button" variant="ghost-muted" disabled={busy} onClick={close}>
          {actions.canEdit ? gt`Cancel` : gt`Close`}
        </Button>
        {actions.canEdit && (
          <Button
            type="button"
            disabled={
              busy ||
              stale ||
              !!problem ||
              missingReplacement ||
              invalidSettings ||
              !validKnowledge(knowledge)
            }
            onClick={() => void operation.run(() => save())}
          >
            {operation.busy
              ? gt`Saving…`
              : creating
                ? gt`Create coordinator`
                : adopting
                  ? gt`Use this thread`
                  : gt`Save changes`}
          </Button>
        )}
      </DialogFooter>
    </EditorDialog>
  );
}

export function BotEditor({
  project,
  title,
  space,
  threadId,
  operation,
  problem,
  close,
}: EditorProps & {
  threadId: ThreadId | undefined;
}) {
  const gt = useGT();
  const actions = useProjectActions(project.environmentId);
  const openChat = useOpenProjectChat(project);
  const [base] = useState(space);
  const current = base.assistants.find((item) => item.threadId === threadId);
  const choices = useRoleConversations(project, space).filter(
    (thread) => thread.id !== space.coordinatorThreadId,
  );
  const [chosenThread, setChosenThread] = useState<ThreadId | null>(null);
  const linked = choices.find((thread) => thread.id === chosenThread);
  const [name, setName] = useState(current?.name ?? "");
  const [instructions, setInstructions] = useState(current?.instructions ?? "");
  const initialColor =
    current?.color ?? BOT_COLORS[base.assistants.length % BOT_COLORS.length] ?? "violet";
  const [color, setColor] = useState(initialColor);
  const [confirming, setConfirming] = useState(false);
  const existing = useRoleThread(project, threadId ?? null);
  const coordinator = useRoleThread(project, space.coordinatorThreadId);
  const model = useModelChoice(project, coordinator && coordinator.modelSelection);
  const access = useConversationAccess(project, model, coordinator?.runtimeMode);
  const stale = !sameBot(base, space, threadId) || (!!chosenThread && !linked);
  const dirty =
    !!chosenThread ||
    color !== initialColor ||
    name !== (current?.name ?? "") ||
    instructions !== (current?.instructions ?? "") ||
    model.picked ||
    access.picked !== null;
  const busy = operation.busy;
  const disabled = !actions.canEdit || busy || stale || !!problem;
  const full = !current && space.assistants.length >= PROJECT_SPACE_MAX_ASSISTANTS;
  const duplicate =
    space.assistants.some(
      (other) =>
        other.threadId !== threadId && other.name.toLowerCase() === name.trim().toLowerCase(),
    ) && name.trim() !== current?.name;
  const bot = (id: ThreadId): ProjectSpaceAssistant => ({
    threadId: id,
    name: name.trim(),
    color,
    instructions: instructions.trim(),
  });
  const save = async () => {
    if (current) {
      await actions.update(space, {
        ...space,
        assistants: space.assistants.map((item) =>
          item.threadId === threadId ? bot(current.threadId) : item,
        ),
      });
      close();
    } else if (chosenThread) {
      if (!linked) return;
      await actions.update(space, {
        ...space,
        assistants: [...space.assistants, bot(chosenThread)],
      });
      close();
      await openChat(() => actions.go(chosenThread));
    } else if (model.selection && access.selected) {
      const id = await actions.createConversation(
        space,
        "assistant",
        name.trim(),
        model.selection,
        (newId) => ({
          ...space,
          assistants: [...space.assistants, bot(newId)],
        }),
        access.selected.mode,
      );
      close();
      await openChat(() => actions.go(id));
    }
  };
  const remove = async () => {
    await actions.update(space, {
      ...space,
      assistants: space.assistants.filter((item) => item.threadId !== threadId),
    });
    close();
  };
  return (
    <EditorDialog busy={busy} dirty={dirty} close={close}>
      <DialogHeader>
        <DialogTitle>{current ? gt`Edit bot` : gt`New bot`}</DialogTitle>
        <DialogDescription>{gt`This bot has its own conversation and shares the instructions and knowledge for ${{ project: title }}.`}</DialogDescription>
      </DialogHeader>
      <DialogPanel>
        {problem}
        <fieldset className="space-y-4" disabled={!actions.canEdit || busy}>
          <label className="grid gap-1.5 text-sm font-medium">
            <T>Bot name</T>
            <Input
              aria-label={gt`Bot name`}
              placeholder={gt`For example, Reviewer`}
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={100}
            />
          </label>
          <div className="flex gap-2">
            {BOT_COLORS.map((item) => (
              <Button
                key={item}
                type="button"
                size="icon"
                variant={item === color ? "outline" : "ghost"}
                aria-label={item}
                aria-pressed={item === color}
                onClick={() => setColor(item)}
              >
                <BotMark color={item} />
              </Button>
            ))}
          </div>
          {!current && (choices.length > 0 || chosenThread) && (
            <label className="grid min-w-0 gap-1.5 text-sm font-medium">
              <T>Bot conversation</T>
              <select
                className={SELECT_STYLE}
                value={chosenThread ?? ""}
                aria-label={gt`Bot conversation`}
                onChange={(event) => {
                  const chosen = choices.find((thread) => thread.id === event.target.value);
                  setChosenThread(chosen?.id ?? null);
                  if (chosen && !name.trim()) setName(chosen.title.slice(0, 100));
                }}
              >
                <option value="">{gt`New conversation`}</option>
                {chosenThread && !linked && (
                  <option value={chosenThread}>{gt`Conversation unavailable`}</option>
                )}
                {choices.map((thread) => (
                  <option key={thread.id} value={thread.id}>
                    {thread.title} · {thread.modelSelection.model}
                  </option>
                ))}
              </select>
            </label>
          )}
          {linked && (
            <p className="text-xs text-muted-foreground">
              <T>This bot keeps the selected conversation’s model and history.</T>
            </p>
          )}
          {existing && (
            <ConversationSettings
              thread={existing}
              entries={model.entries}
              canOpen={!dirty && !confirming}
            />
          )}
          {linked && <ConversationSettings thread={linked} entries={model.entries} />}
          {!current && !chosenThread && (
            <div className="grid gap-3 sm:grid-cols-2 sm:items-start">
              <ModelField {...model} label={gt`Model`} />
              {model.selection && <ConversationAccess access={access} />}
            </div>
          )}
          {!current && !instructions.trim() && (
            <RoleStarters
              choose={(label, role) => {
                if (!name.trim()) setName(label);
                setInstructions(role);
              }}
            />
          )}
          <label className="grid gap-1.5 text-sm font-medium">
            <T>Bot instructions</T>
            <Textarea
              value={instructions}
              rows={4}
              aria-label={gt`Bot instructions`}
              maxLength={PROJECT_SPACE_ASSISTANT_INSTRUCTIONS_MAX_CHARS}
              placeholder={gt`Describe this bot’s responsibilities and how it should report back.`}
              onChange={(event) => setInstructions(event.target.value)}
            />
          </label>
        </fieldset>
        {confirming && (
          <p className="text-sm">
            <T>
              Removing the bot clears its role and instructions. The conversation stays in Threads.
            </T>
          </p>
        )}
        {full && (
          <p className="text-sm">
            <T>You’ve reached this project’s bot limit.</T>
          </p>
        )}
        {duplicate && (
          <p role="alert" className="mt-2 text-sm text-destructive">
            <T>Choose a different bot name.</T>
          </p>
        )}
        <SaveError error={operation.error} stale={stale && !busy} />
      </DialogPanel>
      <DialogFooter>
        {current && actions.canEdit && (
          <Button
            type="button"
            variant="ghost-destructive"
            className="me-auto"
            disabled={disabled}
            onClick={() => (confirming ? void operation.run(remove) : setConfirming(true))}
          >
            {confirming ? gt`Confirm removal` : gt`Remove bot`}
          </Button>
        )}
        <Button
          type="button"
          variant="ghost-muted"
          disabled={busy}
          onClick={confirming ? () => setConfirming(false) : close}
        >
          <T>Cancel</T>
        </Button>
        {!confirming && actions.canEdit && (
          <Button
            type="button"
            disabled={
              disabled ||
              !name.trim() ||
              full ||
              duplicate ||
              (!current && !linked && (!model.selection || !access.selected))
            }
            onClick={() => void operation.run(save)}
          >
            {current ? gt`Save changes` : gt`Create bot`}
          </Button>
        )}
      </DialogFooter>
    </EditorDialog>
  );
}
