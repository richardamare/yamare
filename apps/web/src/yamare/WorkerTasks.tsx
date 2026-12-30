import { useAtomValue } from "@effect/atom-react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { threadKey } from "@t3tools/client-runtime/state/entities";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { deriveThreadSubagentsOverview } from "@t3tools/client-runtime/state/thread-subagents";
import { threadFamilyRead } from "@t3tools/client-runtime/state/threads";
import { asWorkerTask, type WorkerTask } from "@t3tools/client-runtime/yamare/worker-tasks";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { T, useGT, useMessages } from "gt-react";
import { ArrowUpRightIcon, SquareIcon } from "lucide-react";
import type { ReactNode } from "react";

import { useOpenThreadFamily } from "~/components/ThreadRouteView";
import { Button } from "~/components/ui/button";
import {
  useDescendantSubagentShells,
  useHiddenThreadKeys,
  useQuietThreadProjection,
  useReopenedRemoteTasks,
} from "~/state/entities";
import { orchestrationEnvironment } from "~/state/orchestration";
import { threadEnvironment, threadFamilies } from "~/state/threads";
import { useAtomCommand } from "~/state/use-atom-command";
import { useWorkspaceAction } from "./useWorkspaceAction";

export function WorkerRecords({
  coordinator,
  children,
}: {
  coordinator: ScopedThreadRef;
  children: (tasks: readonly WorkerTask[], loading: boolean) => ReactNode;
}) {
  const { environmentId, threadId } = coordinator;
  const resolve = useMessages();
  useOpenThreadFamily(coordinator, true);
  const family = threadFamilyRead(useAtomValue(threadFamilies.familyAtom(environmentId, threadId)));
  const projection = useQuietThreadProjection(coordinator)?.projection ?? null;
  const hidden = useHiddenThreadKeys();
  const overview = deriveThreadSubagentsOverview({
    currentThreadId: threadId,
    projection,
    shells: useDescendantSubagentShells(coordinator),
    reopenedRemoteTaskIds: useReopenedRemoteTasks(coordinator),
    isThreadHidden: (id) => hidden.has(threadKey(scopeThreadRef(environmentId, id))),
    childShellsComplete: family === "settled",
    resolve,
  });
  return children(overview.rows.map(asWorkerTask), projection === null && family !== "settled");
}

export function WorkerDetails({
  worker,
  environmentId,
  canEdit,
  open,
  followUp,
  save,
}: {
  worker: WorkerTask;
  environmentId: EnvironmentId;
  canEdit: boolean;
  open: (id: ThreadId) => void;
  followUp: () => void;
  save: () => void;
}) {
  const gt = useGT();
  const operation = useWorkspaceAction();
  const interrupt = useAtomCommand(threadEnvironment.interruptTurn, { reportFailure: false });
  const stopWorkflow = useAtomCommand(orchestrationEnvironment.stopWorkflow, {
    reportFailure: false,
  });
  const canStopWorkflow = useAtomValue(
    orchestrationEnvironment.stopWorkflow.permissionAtom(environmentId),
  );
  const {
    threadId,
    row: { stopTarget },
  } = worker;
  const stop = async () => {
    if (!stopTarget) return;
    const result =
      stopTarget.kind === "workflow"
        ? await stopWorkflow({ environmentId, input: stopTarget.input })
        : await interrupt({ environmentId, input: stopTarget.input });
    if (result._tag === "Failure") throw squashAtomCommandFailure(result);
  };
  return (
    <div className="space-y-3 px-3 pb-3">
      {worker.description && (
        <p className="max-h-36 overflow-auto text-xs whitespace-pre-wrap text-muted-foreground select-text wrap-anywhere">
          {worker.description}
        </p>
      )}
      {worker.result && (
        <p className="max-h-56 overflow-auto text-sm whitespace-pre-wrap select-text wrap-anywhere">
          {worker.result}
        </p>
      )}
      {operation.error && (
        <p role="alert" className="text-sm text-destructive">
          {operation.error}
        </p>
      )}
      <div className="flex flex-wrap gap-1.5">
        {threadId && (
          <Button variant="outline" size="xs" onClick={() => open(threadId)}>
            <ArrowUpRightIcon />
            {worker.status === "Needs You" ? gt`Respond` : gt`Open thread`}
          </Button>
        )}
        {canEdit && threadId && !worker.row.active && (
          <Button size="xs" variant="outline" onClick={followUp}>
            <T>Follow up</T>
          </Button>
        )}
        {canEdit && (
          <Button size="xs" variant="outline" onClick={save}>
            <T>Save checkpoint</T>
          </Button>
        )}
        {canEdit && stopTarget && (stopTarget.kind !== "workflow" || canStopWorkflow) && (
          <Button
            size="xs"
            variant="ghost-destructive"
            onClick={() => void operation.run(stop)}
            disabled={operation.busy}
          >
            <SquareIcon />
            <T>Stop</T>
          </Button>
        )}
      </div>
    </div>
  );
}
