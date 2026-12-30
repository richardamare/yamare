import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { getNewProjectPathPreview } from "@t3tools/client-runtime/operations/projects";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedProjectRef } from "@t3tools/contracts/environment";
import type { ProjectSpace } from "@t3tools/contracts/projectSpace";
import { T, useGT } from "gt-react";
import { FolderOpenIcon, PlusIcon } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import {
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogTitle,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { isElectron } from "~/env";
import { useNewThreadHandler } from "~/hooks/useHandleNewThread";
import { readThreadShells } from "~/state/entities";
import { lastRegularThread } from "./botThreads";
import { readLocalApi } from "~/localApi";
import { useProject, useServerConfigs } from "~/state/entities";
import { EditorDialog } from "./EditorDialog";
import { AgentSettings } from "./AgentSettings";
import { BotEditor, ProjectEditor } from "./ProjectEditor";
import { useCreateWorkspace, useProjectActions, useProjectSpace } from "./projectSpace";
import { useWorkspaceAction } from "./useWorkspaceAction";
import { showWorkspaceDialog, type WorkspaceDialog as WorkspaceIntent } from "./workspace";

function close() {
  showWorkspaceDialog(null);
}

export default function WorkspaceDialog({ dialog }: { dialog: WorkspaceIntent }) {
  const operation = useWorkspaceAction();
  const [reading, setReading] = useState(false);
  return dialog.kind === "new" ? (
    <NewWorkspace environmentId={dialog.environmentId} operation={operation} />
  ) : (
    <ExistingWorkspace
      dialog={dialog}
      operation={operation}
      reading={reading}
      setReading={setReading}
    />
  );
}

type Operation = ReturnType<typeof useWorkspaceAction>;
function NewWorkspace({
  environmentId,
  operation,
}: {
  environmentId: EnvironmentId;
  operation: Operation;
}) {
  const gt = useGT();
  const create = useCreateWorkspace(environmentId);
  const { canEdit } = useProjectActions(environmentId);
  const [name, setName] = useState("");
  const root = useServerConfigs().get(environmentId)?.newProjectsRoot;
  const [existing, setExisting] = useState(!root);
  const [path, setPath] = useState("");
  const allow = canEdit && name.trim() && (existing ? path.trim() : root);
  const choose = async () => {
    const picked = await readLocalApi()?.dialogs.pickFolder();
    if (!picked) return;
    setPath(picked);
    if (!name.trim()) setName(picked.split(/[/\\]/).filter(Boolean).at(-1) ?? "");
  };
  const submit = async () => {
    if (!allow) return;
    const project = await create(name.trim(), existing ? path : null);
    showWorkspaceDialog({
      kind: "project",
      setup: "start",
      ref: scopeProjectRef(environmentId, project.id),
    });
  };
  return (
    <EditorDialog close={close} busy={operation.busy} dirty={!!name || !!path}>
      <DialogHeader>
        <DialogTitle>
          <T>New project</T>
        </DialogTitle>
        <DialogDescription>
          <T>Choose where your project lives.</T>
        </DialogDescription>
      </DialogHeader>
      <DialogPanel>
        <form
          id="yamare-new-project"
          onSubmit={(event) => {
            event.preventDefault();
            void operation.run(submit);
          }}
        >
          <fieldset className="space-y-4" disabled={operation.busy}>
            <label className="grid gap-1.5 text-sm font-medium">
              <T>Project name</T>
              <Input
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder={gt`Name your project`}
                maxLength={100}
              />
            </label>
            <div className="flex gap-1 rounded-lg bg-muted p-1">
              <Button
                type="button"
                className="flex-1"
                size="sm"
                variant={!existing ? "outline" : "ghost-muted"}
                aria-pressed={!existing}
                disabled={!root}
                onClick={() => setExisting(false)}
              >
                <PlusIcon />
                <T>New folder</T>
              </Button>
              <Button
                type="button"
                className="flex-1"
                size="sm"
                variant={existing ? "outline" : "ghost-muted"}
                aria-pressed={existing}
                onClick={() => setExisting(true)}
              >
                <FolderOpenIcon />
                <T>Existing folder</T>
              </Button>
            </div>
            {existing ? (
              <div className="flex items-center gap-2">
                <Input
                  aria-label={gt`Project folder`}
                  placeholder={gt`Full path to your folder`}
                  value={path}
                  onChange={(event) => setPath(event.target.value)}
                />
                {isElectron && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void operation.run(choose)}
                  >
                    <T>Choose…</T>
                  </Button>
                )}
              </div>
            ) : root ? (
              <div className="space-y-1 text-xs text-muted-foreground">
                <p>
                  <T>
                    Yamare will create a local Git repository with an unsigned first commit for the
                    starter files.
                  </T>
                </p>
                <p className="font-mono break-all">{getNewProjectPathPreview(root, name.trim())}</p>
              </div>
            ) : null}
          </fieldset>
        </form>
        {!canEdit && (
          <p className="text-sm text-muted-foreground">
            <T>This connection is read-only.</T>
          </p>
        )}
        {operation.error && (
          <p role="alert" className="text-sm text-destructive">
            {operation.error}
          </p>
        )}
      </DialogPanel>
      <DialogFooter>
        <Button type="button" variant="ghost-muted" disabled={operation.busy} onClick={close}>
          <T>Cancel</T>
        </Button>
        <Button type="submit" form="yamare-new-project" disabled={operation.busy || !allow}>
          {operation.busy ? gt`Opening…` : existing ? gt`Open project` : gt`Create project`}
        </Button>
      </DialogFooter>
    </EditorDialog>
  );
}

function ExistingWorkspace({
  dialog,
  operation,
  reading,
  setReading,
}: {
  dialog: Exclude<WorkspaceIntent, { kind: "new" }>;
  operation: Operation;
  reading: boolean;
  setReading: (reading: boolean) => void;
}) {
  const gt = useGT();
  const project = useProject(dialog.ref);
  const query = useProjectSpace(dialog.ref);
  // The dialog owns its initial snapshot. A failed refresh or a coordinator
  // created elsewhere must not replace an in-progress editor with another view.
  const [initial, setInitial] = useState<{ title: string; space: ProjectSpace } | null>(null);
  if (!initial && project && query.data && !query.error) {
    setInitial({ title: project.title, space: query.data });
  }
  if (!initial) {
    return (
      <EditorDialog close={close}>
        <DialogHeader>
          <DialogTitle>
            <T>Project</T>
          </DialogTitle>
          <DialogDescription>
            {query.error ?? (project ? gt`Opening project…` : gt`Project unavailable`)}
          </DialogDescription>
        </DialogHeader>
        {query.error && (
          <DialogFooter>
            <Button onClick={query.refresh}>
              <T>Retry</T>
            </Button>
          </DialogFooter>
        )}
      </EditorDialog>
    );
  }
  const problem =
    query.error || !project || !query.data ? (
      <div role="alert" className="mb-3 space-y-2 text-sm text-destructive">
        <p>{query.error ?? gt`Project unavailable`}</p>
        <Button size="sm" variant="outline" onClick={query.refresh}>
          <T>Retry</T>
        </Button>
      </div>
    ) : null;
  const common = {
    project: dialog.ref,
    space: query.data ?? initial.space,
    title: project?.title ?? initial.title,
    operation,
    problem,
    close,
  };
  if (dialog.kind === "agents") return <AgentSettings {...common} />;
  if (dialog.kind === "bot") return <BotEditor {...common} threadId={dialog.threadId} />;
  if (dialog.kind === "open") {
    const threadId =
      initial.space.coordinatorThreadId ??
      lastRegularThread(dialog.ref, initial.space.assistants, readThreadShells());
    return (
      <EditorDialog close={close} busy={operation.busy}>
        <OpenConversation project={dialog.ref} id={threadId} />
      </EditorDialog>
    );
  }
  return (
    <ProjectEditor
      {...common}
      reading={reading}
      setReading={setReading}
      setup={dialog.kind === "project" ? dialog.setup : undefined}
      suggestedCoordinator={dialog.kind === "project" ? dialog.suggestedCoordinator : undefined}
    />
  );
}

function OpenConversation({ project, id }: { project: ScopedProjectRef; id: ThreadId | null }) {
  const openDraft = useNewThreadHandler();
  const { go } = useProjectActions(project.environmentId);
  const started = useRef(false);
  const operation = useWorkspaceAction();
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- wait for the remote project query before navigating to the requested conversation
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void operation.run(async () => {
      if (id) await go(id);
      else await openDraft(project, { environmentSelection: "manual" });
      close();
    });
  }, [go, id, operation, openDraft, project]);
  return (
    <DialogHeader>
      <DialogTitle>
        <T>Opening project…</T>
      </DialogTitle>
      {operation.error && <DialogDescription>{operation.error}</DialogDescription>}
    </DialogHeader>
  );
}

export interface EditorProps {
  project: ScopedProjectRef;
  title: string;
  space: ProjectSpace;
  problem: ReactNode;
  operation: Operation;
  close: () => void;
}
