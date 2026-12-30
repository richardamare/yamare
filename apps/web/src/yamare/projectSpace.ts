import { scopeProjectRef, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/models";
import { findProjectByPath } from "@t3tools/client-runtime/state/projects";
import {
  createEnvironmentRpcCommand,
  createEnvironmentRpcQueryAtomFamily,
  isAtomCommandOutcomeUnknown,
  squashAtomCommandFailure,
  type AtomCommandResult,
} from "@t3tools/client-runtime/state/runtime";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import { CommandId, type EnvironmentId, type ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedProjectRef } from "@t3tools/contracts/environment";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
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
import { newMessageId, newProjectId, newThreadId, randomUUID } from "~/lib/utils";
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

export function useProjectModels(
  environmentId: EnvironmentId,
  projectId: ScopedProjectRef["projectId"] | null,
) {
  const providers = useEnvironmentProvidersIgnoringCheckedAt().get(environmentId) ?? [];
  const settings = useServerConfigs().get(environmentId)?.settings ?? DEFAULT_SERVER_SETTINGS;
  const entries = providerInstanceEntriesFor(providers, settings, projectId).filter(
    isProviderInstancePickerReady,
  );
  const preferred = resolveProjectSettings(settings, projectId).settings.defaultModelSelection;
  const defaultModel =
    preferred && entries.some((entry) => entry.instanceId === preferred.instanceId)
      ? preferred
      : resolveProjectDefaultProviderModelSelection(providers, settings, projectId);
  return { entries, providers, defaultModel };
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
  const save = useAtomCommand(saveSpace, { reportFailure: false });
  const launch = useOrchestrationCommand(launchConversation, { reportFailure: false });
  const removeUnused = useAtomCommand(threadEnvironment.delete, { reportFailure: false });
  const start = useOrchestrationCommand(threadEnvironment.startTurn, { reportFailure: false });
  const canEdit = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  const settings = useServerConfigs().get(environmentId)?.settings ?? DEFAULT_SERVER_SETTINGS;
  const navigate = useNavigate();
  const gt = useGT();

  function go(threadId: ThreadId) {
    return navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(scopeThreadRef(environmentId, threadId)),
    });
  }

  function persist(space: ProjectSpace, content: ProjectSpaceContent) {
    const { instructions, knowledge, coordinatorThreadId, assistants, tasks } = content;
    return save({
      environmentId,
      input: {
        projectId: space.projectId,
        expectedRevision: space.revision,
        instructions,
        knowledge,
        coordinatorThreadId,
        assistants,
        tasks,
      },
    });
  }

  async function createConversation(
    space: ProjectSpace,
    title: string,
    modelSelection: ModelSelection,
    attach: (id: ThreadId) => ProjectSpaceContent,
  ) {
    const project = readProjects().find(
      (item) => item.environmentId === environmentId && item.id === space.projectId,
    );
    if (!project) throw new Error(gt`This project is unavailable.`);
    const threadId = newThreadId();
    valueOf(
      await launch({
        environmentId,
        input: {
          commandId: CommandId.make(randomUUID()),
          creationSource: "web",
          threadId,
          projectId: space.projectId,
          title,
          modelSelection,
          runtimeMode: resolveProjectSettings(settings, space.projectId, project).settings
            .defaultRuntimeMode,
          interactionMode: "default",
          workspaceStrategy: { type: "root" },
        },
      }),
    );
    const saved = await persist(space, attach(threadId));
    if (saved._tag === "Failure" && !isAtomCommandOutcomeUnknown(saved)) {
      // A stale dialog must never overwrite a newer coordinator. Only discard a still-empty thread.
      await removeUnused({ environmentId, input: { threadId, onlyIfUnused: true } });
    }
    valueOf(saved);
    return threadId;
  }

  async function message(
    projectId: ScopedProjectRef["projectId"],
    threadId: ThreadId,
    text: string,
  ) {
    const shell = readThreadShell(scopeThreadRef(environmentId, threadId));
    if (!shell || shell.archivedAt || shell.projectId !== projectId)
      throw new Error(gt`Open the coordinator before sending this task.`);
    valueOf(
      await start({
        environmentId,
        input: {
          commandId: CommandId.make(randomUUID()),
          threadId,
          message: { messageId: newMessageId(), role: "user", text, attachments: [] },
          runtimeMode: shell.runtimeMode,
          interactionMode: shell.interactionMode,
          createdAt: new Date().toISOString(),
          resendAfterSocketLoss: false,
        },
      }),
    );
  }

  return {
    canEdit,
    go,
    createConversation,
    message,
    update: async (space: ProjectSpace, content: ProjectSpaceContent) =>
      valueOf(await persist(space, content)),
  };
}
