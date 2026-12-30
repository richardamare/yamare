import { scopeProjectRef, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/models";
import { findProjectByPath } from "@t3tools/client-runtime/state/projects";
import {
  createEnvironmentRpcCommand,
  createEnvironmentRpcQueryAtomFamily,
  isAtomCommandInterrupted,
  isAtomCommandOutcomeUnknown,
  squashAtomCommandFailure,
  type AtomCommandResult,
} from "@t3tools/client-runtime/state/runtime";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import {
  CommandId,
  type EnvironmentId,
  type MessageId,
  type ThreadId,
} from "@t3tools/contracts/baseSchemas";
import type { ScopedProjectRef } from "@t3tools/contracts/environment";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import type { RuntimeMode } from "@t3tools/contracts/providerPolicy";
import { ORCHESTRATION_V2_WS_METHODS } from "@t3tools/contracts/orchestrationV2";
import type { ProjectSpace, ProjectSpaceContent } from "@t3tools/contracts/projectSpace";
import { WS_METHODS } from "@t3tools/contracts/rpc";
import { DEFAULT_SERVER_SETTINGS } from "@t3tools/contracts/settings";
import { resolveProjectSettings } from "@t3tools/shared/projectSettings";
import { useNavigate } from "@tanstack/react-router";
import * as Effect from "effect/Effect";
import { useGT } from "gt-react";

import { stackedThreadToast, toastManager } from "~/components/ui/toast";
import { connectionAtomRuntime } from "~/connection/runtime";
import { newProjectId, randomUUID } from "~/lib/utils";
import {
  isProviderInstancePickerReady,
  providerInstanceEntriesFor,
  resolveProjectDefaultProviderModelSelection,
} from "~/providerInstances";
import { readProjects, readThreadShell, useServerConfigs, waitForProject } from "~/state/entities";
import { useEnvironmentProvidersIgnoringCheckedAt } from "~/state/environments";
import { projectEnvironment } from "~/state/projects";
import { useEnvironmentQuery } from "~/state/query";
import { useEnvironmentScope } from "~/state/session";
import { threadEnvironment } from "~/state/threads";
import { useAtomCommand } from "~/state/use-atom-command";
import { useOrchestrationCommand } from "~/state/use-orchestration-command";
import { buildThreadRouteParams } from "~/threadRoutes";

import { beginConversationLaunch } from "./conversationLaunch";
import { hasPendingSettings } from "./roleSettings";

export function newSendAttempt(messageId: MessageId) {
  return {
    messageId,
    commandId: CommandId.make(randomUUID()),
    createdAt: new Date().toISOString(),
  };
}

const inspectSpace = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "project-space:inspect",
  tag: WS_METHODS.getProjectSpace,
});

const spaceQuery = createEnvironmentRpcQueryAtomFamily(connectionAtomRuntime, {
  label: "project-space:get",
  tag: WS_METHODS.getProjectSpace,
  idleTtlMs: 60_000,
  staleTimeMs: 5_000,
});

const saveSpace = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "project-space:save",
  tag: WS_METHODS.saveProjectSpace,
  onSettled: ({ environmentId, input }, registry) =>
    Effect.sync(() => {
      registry.refresh(spaceQuery({ environmentId, input: { projectId: input.projectId } }));
    }),
});

const launchConversation = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "project-space:launch",
  tag: ORCHESTRATION_V2_WS_METHODS.launchThread,
});

function valueOf<A, E>(result: AtomCommandResult<A, E>): A {
  if (result._tag === "Failure") throw squashAtomCommandFailure(result);
  return result.value;
}

export function useProjectSpace(ref: ScopedProjectRef | null) {
  return useEnvironmentQuery(
    ref === null
      ? null
      : spaceQuery({
          environmentId: ref.environmentId,
          input: { projectId: ref.projectId },
        }),
  );
}

export function useReadProjectSpace() {
  const inspect = useAtomCommand(inspectSpace, { reportFailure: false });
  return async ({ environmentId, projectId }: ScopedProjectRef) =>
    valueOf(await inspect({ environmentId, input: { projectId } }));
}

export function useProjectModels(
  environmentId: EnvironmentId,
  projectId: ScopedProjectRef["projectId"] | null,
) {
  const providers = useEnvironmentProvidersIgnoringCheckedAt().get(environmentId) ?? [];
  const config = useServerConfigs().get(environmentId);
  const settings = config?.settings ?? DEFAULT_SERVER_SETTINGS;
  const entries = providerInstanceEntriesFor(providers, settings, projectId).filter(
    isProviderInstancePickerReady,
  );
  const preferred = resolveProjectSettings(settings, projectId).settings.defaultModelSelection;
  const defaultModel =
    preferred && entries.some((entry) => entry.instanceId === preferred.instanceId)
      ? preferred
      : resolveProjectDefaultProviderModelSelection(providers, settings, projectId);
  return {
    entries,
    providers,
    defaultModel,
    batchEnabled: config?.environment.capabilities.projectTaskBatches === true,
    presetsEnabled: config?.environment.capabilities.projectWorkerPresets === true,
    modesEnabled: config?.environment.capabilities.projectWorkerModes === true,
    policy: config?.managedPolicy,
  };
}

export function useCreateWorkspace(environmentId: EnvironmentId) {
  const create = useAtomCommand(projectEnvironment.create, { reportFailure: false });
  const createNew = useAtomCommand(projectEnvironment.createNew, { reportFailure: false });
  const gt = useGT();

  return async (name: string, folder: string | null): Promise<EnvironmentProject> => {
    if (folder === null) {
      const result = valueOf(await createNew({ environmentId, input: { name } }));
      if (result.commitError) {
        toastManager.add(
          stackedThreadToast({
            type: "warning",
            title: gt`Created ${{ name }} without a first commit`,
            description: result.commitError,
          }),
        );
      }
      return waitForProject(scopeProjectRef(environmentId, result.projectId));
    }
    const match = findProjectByPath(
      readProjects().filter((project) => project.environmentId === environmentId),
      folder,
    );
    if (match) {
      if (match.archivedAt)
        throw new Error(gt`Restore this project in Settings before opening it.`);
      return match;
    }
    const projectId = newProjectId();
    valueOf(
      await create({
        environmentId,
        input: {
          projectId,
          title: name,
          workspaceRoot: folder,
          createWorkspaceRootIfMissing: false,
          defaultModelSelection: null,
        },
      }),
    );
    return waitForProject(scopeProjectRef(environmentId, projectId));
  };
}

export function useProjectActions(environmentId: EnvironmentId) {
  const inspect = useAtomCommand(inspectSpace, { reportFailure: false });
  const save = useAtomCommand(saveSpace, { reportFailure: false });
  const launch = useOrchestrationCommand(launchConversation, { reportFailure: false });
  const removeUnused = useAtomCommand(threadEnvironment.delete, { reportFailure: false });
  const start = useOrchestrationCommand(threadEnvironment.startTurn, { reportFailure: false });
  const canEdit = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  const navigate = useNavigate();
  const gt = useGT();

  function go(threadId: ThreadId) {
    return navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(scopeThreadRef(environmentId, threadId)),
    });
  }

  function persist(
    space: ProjectSpace,
    content: ProjectSpaceContent,
    clearArchivedCoordinator = false,
  ) {
    const {
      instructions,
      knowledge,
      coordinatorThreadId,
      coordinatorInstructions,
      workerPresets,
      assistants,
      tasks,
    } = content;
    return save({
      environmentId,
      input: {
        projectId: space.projectId,
        expectedRevision: space.revision,
        ...(clearArchivedCoordinator ? { clearArchivedCoordinator } : {}),
        instructions,
        knowledge,
        coordinatorThreadId,
        coordinatorInstructions,
        workerPresets,
        assistants,
        tasks,
      },
    });
  }

  async function createConversation(
    space: ProjectSpace,
    role: "coordinator" | "assistant",
    title: string,
    modelSelection: ModelSelection,
    attach: (id: ThreadId) => ProjectSpaceContent,
    runtimeMode: RuntimeMode,
  ) {
    const project = readProjects().find(
      (item) => item.environmentId === environmentId && item.id === space.projectId,
    );
    if (!project) throw new Error(gt`This project is unavailable.`);
    const pending = beginConversationLaunch(
      scopeProjectRef(environmentId, space.projectId),
      space.revision,
      role,
      title,
      modelSelection,
      runtimeMode,
    );
    const { threadId, commandId } = pending;
    const existing = readThreadShell(scopeThreadRef(environmentId, threadId));
    if (
      existing &&
      (existing.projectId !== space.projectId ||
        existing.archivedAt ||
        existing.delegatedFrom ||
        existing.lineage.relationshipToParent === "subagent" ||
        existing.providerInstanceId !== modelSelection.instanceId ||
        existing.modelSelection.model !== modelSelection.model ||
        existing.runtimeMode !== runtimeMode)
    ) {
      pending.finish();
      throw new Error(
        gt`The unfinished conversation changed. Reopen this project and check its threads.`,
      );
    }
    if (!existing) {
      // The server deduplicates a previously accepted launch by command ID, even after a restart.
      const launched = await launch({
        environmentId,
        input: {
          commandId,
          creationSource: "web",
          threadId,
          projectId: space.projectId,
          title,
          modelSelection,
          runtimeMode,
          interactionMode: "default",
          workspaceStrategy: { type: "root" },
        },
      });
      if (
        launched._tag === "Failure" &&
        !isAtomCommandOutcomeUnknown(launched) &&
        !isAtomCommandInterrupted(launched)
      ) {
        pending.finish();
      }
      valueOf(launched);
    }
    const saved = await persist(space, attach(threadId));
    if (saved._tag === "Failure") {
      // An earlier attempt may already have attached this conversation. Check before deleting
      // or creating anything. An unanswered check keeps the original IDs available for retry.
      const latest = await inspect({ environmentId, input: { projectId: space.projectId } });
      if (latest._tag === "Success") {
        const attached =
          latest.value.coordinatorThreadId === threadId ||
          latest.value.archivedCoordinatorThreadId === threadId ||
          latest.value.assistants.some((assistant) => assistant.threadId === threadId);
        if (attached) {
          pending.finish();
          return threadId;
        }
        if (!isAtomCommandOutcomeUnknown(saved) && !isAtomCommandInterrupted(saved)) {
          await removeUnused({ environmentId, input: { threadId, onlyIfUnused: true } });
          pending.finish();
        }
      }
      throw squashAtomCommandFailure(saved);
    }
    pending.finish();
    return threadId;
  }

  async function message(
    projectId: ScopedProjectRef["projectId"],
    threadId: ThreadId,
    text: string,
    attempt: ReturnType<typeof newSendAttempt>,
    revision: number,
    destination?: ThreadId,
  ) {
    const checked = await inspect({ environmentId, input: { projectId } });
    if (checked._tag === "Failure")
      return { error: squashAtomCommandFailure(checked), space: null };
    const current = checked.value;
    if (current.coordinatorThreadId !== threadId || current.revision !== revision)
      return {
        error: new Error(
          gt`This project changed. Check the coordinator and reopen the task before sending.`,
        ),
        space: current,
      };
    const shell = readThreadShell(scopeThreadRef(environmentId, threadId));
    if (!shell || shell.archivedAt || shell.projectId !== projectId)
      return {
        error: new Error(gt`Open the coordinator before sending this task.`),
        space: current,
      };
    const target = destination && readThreadShell(scopeThreadRef(environmentId, destination));
    if (
      hasPendingSettings(shell) ||
      (destination &&
        (!target ||
          target.archivedAt ||
          target.projectId !== projectId ||
          hasPendingSettings(target)))
    ) {
      return {
        error: new Error(gt`Check the conversation and its settings before sending work.`),
        space: current,
      };
    }
    const result = await start({
      environmentId,
      input: {
        commandId: attempt.commandId,
        threadId,
        message: { messageId: attempt.messageId, role: "user", text, attachments: [] },
        runtimeMode: shell.runtimeMode,
        interactionMode: shell.interactionMode,
        createdAt: attempt.createdAt,
        resendAfterSocketLoss: false,
      },
    });
    if (result._tag === "Failure") {
      const error = squashAtomCommandFailure(result);
      if (isAtomCommandOutcomeUnknown(result) || isAtomCommandInterrupted(result)) throw error;
      return { error, space: current };
    }
    return null;
  }

  return {
    canEdit,
    go,
    createConversation,
    message,
    update: async (
      space: ProjectSpace,
      content: ProjectSpaceContent,
      clearArchivedCoordinator = false,
    ) => valueOf(await persist(space, content, clearArchivedCoordinator)),
  };
}
