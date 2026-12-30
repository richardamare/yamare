import { useAtomValue } from "@effect/atom-react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { threadKey } from "@t3tools/client-runtime/state/entities";
import {
  createEnvironmentRpcQueryAtomFamily,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { deriveThreadSubagentsOverview } from "@t3tools/client-runtime/state/thread-subagents";
import { threadFamilyRead } from "@t3tools/client-runtime/state/threads";
import { asWorkerTask, type WorkerTask } from "@t3tools/client-runtime/yamare/worker-tasks";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { ORCHESTRATION_V2_WS_METHODS } from "@t3tools/contracts/orchestrationV2";
import { T, useGT, useMessages } from "gt-react";
import { ArrowUpRightIcon, SquareIcon } from "lucide-react";
import { useEffect, type ReactNode } from "react";

import { connectionAtomRuntime } from "~/connection/runtime";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { useEnvironmentQuery } from "~/state/query";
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
import { TaskResult } from "./TaskResult";
import { useWorkspaceAction } from "./useWorkspaceAction";

// The live stream intentionally carries abbreviated prompts and results. Fetch one
// expanded worker only, using the existing bounded projection RPC.
const workerDetail = createEnvironmentRpcQueryAtomFamily(connectionAtomRuntime, {
  label: "project-space:worker",
  tag: ORCHESTRATION_V2_WS_METHODS.getThreadProjection,
  staleTimeMs: 30_000,
  idleTtlMs: 60_000,
});

export function WorkerRecords({
  coordinator,
  refreshOnDiscovery,
  children,
}: {
  coordinator: ScopedThreadRef;
  refreshOnDiscovery: (() => void) | null;
  children: (tasks: readonly WorkerTask[], loading: boolean) => ReactNode;
}) {
  const { environmentId, threadId } = coordinator;
  const resolve = useMessages();
  const gt = useGT();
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
  const workerStates = refreshOnDiscovery
    ? overview.rows
        .filter((row) => row.childThreadId)
        .map((row) => `${row.childThreadId}:${row.status}`)
        .join(",")
    : "";
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- only reconcile outstanding send receipts as child threads arrive or finish in the live family
  useEffect(() => {
    if (workerStates) refreshOnDiscovery?.();
  }, [workerStates, refreshOnDiscovery]);
  if (family === "failed" && !overview.rows.length) {
    return (
      <div className="space-y-2 p-3 text-sm text-muted-foreground">
        <p role="alert">{gt`Could not load worker threads.`}</p>
        <Button
          size="sm"
          variant="outline"
          onClick={() => threadFamilies.refresh(appAtomRegistry, environmentId, threadId)}
        >
          <T>Retry</T>
        </Button>
      </div>
    );
  }
  return children(overview.rows.map(asWorkerTask), projection === null && family !== "settled");
}

export function WorkerDetails({
  worker: preview,
  environmentId,
  canEdit,
  open,
  followUp,
  hasCheckpoint,
  review,
  save,
}: {
  worker: WorkerTask;
  environmentId: EnvironmentId;
  canEdit: boolean;
  open: (id: ThreadId) => void;
  followUp: () => void;
  hasCheckpoint: boolean;
  review: ((worker: WorkerTask) => void) | null;
  save: (worker: WorkerTask) => void;
}) {
  const gt = useGT();
  const agent = preview.row.rawSubagent ?? preview.row.subagent;
  const detail = useEnvironmentQuery(
    agent && (agent.promptOmitted || agent.resultOmitted)
      ? workerDetail({
          environmentId,
          input: { threadId: agent.threadId, fields: ["subagents"], subagentId: agent.id },
        })
      : null,
  );
  const expanded = detail.data?.subagents.find((item) => item.id === agent?.id);
  const worker = expanded ? asWorkerTask({ ...preview.row, rawSubagent: expanded }) : preview;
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
        <details className="text-xs text-muted-foreground" open={!worker.result}>
          <summary className="cursor-pointer hover:text-foreground">
            <T>Worker instructions</T>
          </summary>
          <p className="mt-1 max-h-36 overflow-auto whitespace-pre-wrap select-text wrap-anywhere">
            {worker.description}
          </p>
        </details>
      )}
      {detail.isPending && (
        <p role="status" className="text-xs text-muted-foreground">
          <T>Loading full result…</T>
        </p>
      )}
      {detail.error && (
        <div className="text-xs text-muted-foreground">
          <p role="alert">
            <T>The full result could not be loaded.</T>
          </p>
          <Button size="xs" variant="outline" onClick={detail.refresh}>
            <T>Retry</T>
          </Button>
        </div>
      )}
      {worker.result && (
        <TaskResult environmentId={environmentId} threadId={threadId} text={worker.result} />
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
        {canEdit && review && threadId && worker.status === "Done" && (
          <Button
            size="xs"
            variant="outline"
            disabled={detail.isPending}
            onClick={() => review(worker)}
          >
            <T>Request review…</T>
          </Button>
        )}
        {canEdit && (
          <Button
            size="xs"
            variant="outline"
            disabled={detail.isPending}
            onClick={() => save(worker)}
          >
            {hasCheckpoint ? gt`Update checkpoint` : gt`Save checkpoint`}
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
