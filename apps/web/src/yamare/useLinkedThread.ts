import type { ScopedThreadRef } from "@t3tools/contracts/environment";

import { useOpenThreadFamily } from "~/components/ThreadRouteView";
import { useQuietThreadShell } from "~/state/entities";

/** Older settled workers can be omitted from the initial shell after reopening a project. */
export function useLinkedThread(ref: ScopedThreadRef | null) {
  const thread = useQuietThreadShell(ref);
  useOpenThreadFamily(ref, ref !== null && thread === null);
  return thread;
}
