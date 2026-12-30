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
import { KnowledgeEditor, validKnowledge } from "./KnowledgeEditor";
import { ModelField, SELECT_STYLE, useModelChoice } from "./ModelField";
import { BOT_COLORS, BotMark, ProjectMark } from "./ProjectMark";
import type { EditorProps } from "./WorkspaceDialog";
import { useProjectActions } from "./projectSpace";
import { showTaskDock, useWorkspace } from "./workspace";

function useFocusProject(project: ScopedProjectRef) {
  const groups = useSidebarProjectGroups();
  const group = groups.find((candidate) =>
    candidate.memberProjectRefs.some((ref) => scopedProjectKey(ref) === scopedProjectKey(project)),
  );
  return () => {
    if (group) useUiStateStore.getState().setSidebarProjectScopeKeys([group.projectKey]);
    const { dock } = useWorkspace.getState();
    if (dock) showTaskDock(project, dock.tab);
  };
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
  close,
  reading,
  setReading,
}: EditorProps & {
  reading: boolean;
  setReading: (reading: boolean) => void;
}) {
  const gt = useGT();
  const focusProject = useFocusProject(project);
  const actions = useProjectActions(project.environmentId);
  const model = useModelChoice(project);
  const openDraft = useNewThreadHandler();
  // Compare the revision we actually edited, even after an unrelated task refreshes the query.
  const [base] = useState(space);
  const instructionsId = useId();
  const [instructions, setInstructions] = useState(base.instructions);
  const [knowledge, setKnowledge] = useState(base.knowledge);
  const [coordinator, setCoordinator] = useState<ThreadId | "new" | "none" | "archived">(
    base.coordinatorThreadId ?? (base.archivedCoordinatorThreadId ? "archived" : "new"),
  );
  const stale = space.revision !== base.revision;
  const threads = useQuietThreadShells().filter(
    (thread) =>
      thread.environmentId === project.environmentId &&
      thread.projectId === project.projectId &&
      !thread.archivedAt &&
      thread.lineage.relationshipToParent !== "subagent" &&
      !thread.delegatedFrom &&
      !space.assistants.some(({ threadId }) => thread.id === threadId),
  );
  const creating = coordinator === "new" && model.selection !== null;
  const missingReplacement = coordinator === "new" && !creating && !!base.coordinatorThreadId;
  const busy = operation.busy || reading;
  const save = async () => {
    if (missingReplacement) return;
    const content = {
      ...base,
      instructions: instructions.trim(),
      knowledge: knowledge.map((doc) => ({ ...doc, title: doc.title.trim() })),
      coordinatorThreadId:
        coordinator === "new" || coordinator === "none" || coordinator === "archived"
          ? null
          : coordinator,
    };
    let id = content.coordinatorThreadId;
    if (creating && model.selection) {
      const firstTitle = gt`Coordinator · ${{ project: title }}`;
      const used = new Set(threads.map((thread) => thread.title));
      let conversation = firstTitle;
      for (let index = 2; used.has(conversation); index++)
        conversation = `${firstTitle} (${index})`;
      id = await actions.createConversation(
        base,
        "coordinator",
        conversation,
        model.selection,
        (threadId) => ({ ...content, coordinatorThreadId: threadId }),
      );
    } else {
      await actions.update(base, content, coordinator === "none");
    }
    focusProject();
    close();
    if (id === null) {
      await openDraft(project, { environmentSelection: "manual" });
    } else {
      if (id !== base.coordinatorThreadId)
        showTaskDock(project, base.tasks.length ? "mine" : "workers");
      await actions.go(id);
    }
  };
  return (
    <>
      <DialogHeader>
        <DialogTitle>
          <span className="flex items-center gap-2 pe-4">
            <ProjectMark name={title} large />
            <span className="truncate">{title}</span>
          </span>
        </DialogTitle>
        <DialogDescription>
          <T>The coordinator keeps decisions in one conversation and tracks work you delegate.</T>
        </DialogDescription>
      </DialogHeader>
      <DialogPanel>
        <fieldset className="space-y-5" disabled={!actions.canEdit || busy}>
          <div className="grid gap-3 sm:grid-cols-2">
            <label
              className={cn(
                "grid min-w-0 content-start gap-1.5 text-sm font-medium",
                coordinator !== "new" && "sm:col-span-2",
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
            {coordinator === "new" && <ModelField {...model} label={gt`Coordinator model`} />}
          </div>
          {base.tasks.length > 0 &&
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
              <label htmlFor={instructionsId}>
                <T>Project instructions</T>
              </label>
              {actions.canEdit && !instructions.trim() && (
                <Button
                  type="button"
                  size="xs"
                  variant="ghost-muted"
                  onClick={() =>
                    setInstructions(
                      gt`As coordinator, keep decisions in this conversation. When I ask for parallel work, give each worker one outcome and clear acceptance criteria. Use separate Git worktrees for parallel edits. Keep the requested models. Ask a fresh reviewer to check substantial changes. Report decisions first, then evidence, blockers and next steps. Keep unanswered questions visible and leave final acceptance to me.`,
                    )
                  }
                >
                  <T>Use coordinator template</T>
                </Button>
              )}
            </div>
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
        <Button type="button" variant="ghost-muted" disabled={busy} onClick={close}>
          {actions.canEdit ? gt`Cancel` : gt`Close`}
        </Button>
        {actions.canEdit && (
          <Button
            type="button"
            disabled={busy || stale || missingReplacement || !validKnowledge(knowledge)}
            onClick={() => void operation.run(save)}
          >
            {operation.busy ? gt`Saving…` : creating ? gt`Create coordinator` : gt`Save changes`}
          </Button>
        )}
      </DialogFooter>
    </>
  );
}

export function BotEditor({
  project,
  title,
  space,
  threadId,
  operation,
  close,
}: EditorProps & {
  threadId: ThreadId | undefined;
}) {
  const gt = useGT();
  const actions = useProjectActions(project.environmentId);
  const focusProject = useFocusProject(project);
  const [base] = useState(space);
  const current = base.assistants.find((item) => item.threadId === threadId);
  const [name, setName] = useState(current?.name ?? "");
  const [instructions, setInstructions] = useState(current?.instructions ?? "");
  const [color, setColor] = useState(
    current?.color ?? BOT_COLORS[base.assistants.length % BOT_COLORS.length] ?? "violet",
  );
  const [confirming, setConfirming] = useState(false);
  const model = useModelChoice(project);
  const stale = space.revision !== base.revision || (!!threadId && !current);
  const busy = operation.busy;
  const disabled = !actions.canEdit || busy || stale;
  const full = !current && base.assistants.length >= PROJECT_SPACE_MAX_ASSISTANTS;
  const bot = (id: ThreadId): ProjectSpaceAssistant => ({
    threadId: id,
    name: name.trim(),
    color,
    instructions: instructions.trim(),
  });
  const save = async () => {
    if (current) {
      await actions.update(base, {
        ...base,
        assistants: base.assistants.map((item) =>
          item.threadId === threadId ? bot(current.threadId) : item,
        ),
      });
      close();
    } else if (model.selection) {
      const id = await actions.createConversation(
        base,
        "assistant",
        name.trim(),
        model.selection,
        (newId) => ({
          ...base,
          assistants: [...base.assistants, bot(newId)],
        }),
      );
      focusProject();
      close();
      await actions.go(id);
    }
  };
  const remove = async () => {
    await actions.update(base, {
      ...base,
      assistants: base.assistants.filter((item) => item.threadId !== threadId),
    });
    close();
  };
  return (
    <>
      <DialogHeader>
        <DialogTitle>{current ? gt`Edit bot` : gt`New bot`}</DialogTitle>
        <DialogDescription>{gt`This bot has its own conversation and shares the instructions and knowledge for ${{ project: title }}.`}</DialogDescription>
      </DialogHeader>
      <DialogPanel>
        <fieldset className="space-y-4" disabled={disabled}>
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
          {!current && <ModelField {...model} label={gt`Model`} />}
          {!current && !instructions.trim() && (
            <div className="flex flex-wrap items-center gap-1">
              <span className="me-1 text-xs text-muted-foreground">
                <T>Start from a role</T>
              </span>
              {[
                {
                  label: gt`Developer`,
                  role: gt`Implement the requested change. Keep the scope narrow, run focused checks and report what changed, what passed and what remains uncertain.`,
                },
                {
                  label: gt`Reviewer`,
                  role: gt`Review the requested work independently. Leave files unchanged. Verify the claims and report concrete findings with evidence and any remaining gaps.`,
                },
                {
                  label: gt`Researcher`,
                  role: gt`Research the question using the available sources. Leave files unchanged. Separate facts from assumptions, cite the evidence and identify the next decision.`,
                },
              ].map(({ label, role }) => (
                <Button
                  key={label}
                  type="button"
                  size="xs-pill"
                  variant="outline"
                  onClick={() => {
                    if (!name.trim()) setName(label);
                    setInstructions(role);
                  }}
                >
                  {label}
                </Button>
              ))}
            </div>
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
            disabled={disabled || !name.trim() || full || (!current && !model.selection)}
            onClick={() => void operation.run(save)}
          >
            {current ? gt`Save changes` : gt`Create bot`}
          </Button>
        )}
      </DialogFooter>
    </>
  );
}
