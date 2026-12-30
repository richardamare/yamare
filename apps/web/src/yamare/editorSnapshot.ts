import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ProjectSpace, ProjectWorkerPreset } from "@t3tools/contracts/projectSpace";

export function sameWorkerPreset(
  base: ProjectSpace,
  latest: ProjectSpace,
  id: ProjectWorkerPreset["id"] | undefined,
) {
  if (base.projectId !== latest.projectId) return false;
  if (id === undefined) return true;
  const prior = base.workerPresets?.find((item) => item.id === id);
  const current = latest.workerPresets?.find((item) => item.id === id);
  return (
    !!prior &&
    !!current &&
    prior.name === current.name &&
    prior.instructions === current.instructions &&
    prior.instanceId === current.instanceId &&
    prior.model === current.model &&
    prior.runtimeMode === current.runtimeMode &&
    prior.interactionMode === current.interactionMode &&
    prior.isolation === current.isolation
  );
}

/** Rebase edits over unrelated task updates. The final save still checks the current revision. */
export function sameProjectSettings(base: ProjectSpace, latest: ProjectSpace) {
  return (
    base.projectId === latest.projectId &&
    base.coordinatorThreadId === latest.coordinatorThreadId &&
    base.archivedCoordinatorThreadId === latest.archivedCoordinatorThreadId &&
    (base.coordinatorInstructions ?? "") === (latest.coordinatorInstructions ?? "") &&
    base.instructions === latest.instructions &&
    base.knowledge.length === latest.knowledge.length &&
    base.knowledge.every((doc, index) => {
      const current = latest.knowledge[index];
      return doc.id === current?.id && doc.title === current.title && doc.text === current.text;
    })
  );
}

export function sameBot(base: ProjectSpace, latest: ProjectSpace, id: ThreadId | undefined) {
  if (base.projectId !== latest.projectId) return false;
  if (!id) return true;
  const before = base.assistants.find((item) => item.threadId === id);
  const after = latest.assistants.find((item) => item.threadId === id);
  return (
    !!before &&
    !!after &&
    before.name === after.name &&
    before.color === after.color &&
    before.instructions === after.instructions
  );
}
