import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ScopedProjectRef, ScopedThreadRef } from "@t3tools/contracts/environment";
import type { ThreadId } from "@t3tools/contracts/baseSchemas";

import { useOpenThreadFamily } from "~/components/ThreadRouteView";
import { useQuietThreadShell } from "~/state/entities";

/** Older settled workers can be omitted from the initial shell after reopening a project. */
export function useLinkedThread(ref: ScopedThreadRef | null) {
  const thread = useQuietThreadShell(ref);
  useOpenThreadFamily(ref, ref !== null && thread === null);
  return thread;
}

/** Undefined means no role was assigned. Null means its conversation is unavailable. */
export function useRoleThread(project: ScopedProjectRef, id: ThreadId | null) {
  const shell = useLinkedThread(id ? scopeThreadRef(project.environmentId, id) : null);
  if (!id) return undefined;
  return shell &&
    shell.projectId === project.projectId &&
    shell.environmentId === project.environmentId &&
    !shell.archivedAt
    ? shell
    : null;
}
