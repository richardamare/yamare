import { scopedProjectKey } from "@t3tools/client-runtime/environment";
import { CommandId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedProjectRef } from "@t3tools/contracts/environment";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import * as Schema from "effect/Schema";

import { readLocalStorageValue, writeLocalStorageValue } from "~/hooks/useLocalStorage";
import { newThreadId, randomUUID } from "~/lib/utils";

const PendingLaunch = Schema.NullOr(
  Schema.Struct({
    commandId: CommandId,
    threadId: ThreadId,
    revision: Schema.Number,
    title: Schema.String,
    provider: Schema.String,
    model: Schema.String,
  }),
);

// Preserve at most one unfinished launch per role in a project. No prompt or project contents
// are included. Only another explicit click in the same editor can resume the operation.
export function beginConversationLaunch(
  ref: ScopedProjectRef,
  revision: number,
  role: "coordinator" | "assistant",
  title: string,
  model: ModelSelection,
) {
  const key = `yamare:pending-launch:v1:${scopedProjectKey(ref)}:${role}`;
  const previous = readLocalStorageValue(key, null, PendingLaunch);
  const pending =
    previous &&
    previous.revision === revision &&
    previous.title === title &&
    previous.provider === model.instanceId &&
    previous.model === model.model
      ? previous
      : {
          commandId: CommandId.make(randomUUID()),
          threadId: newThreadId(),
          revision,
          title,
          provider: model.instanceId,
          model: model.model,
        };
  if (pending !== previous) writeLocalStorageValue(key, pending, null, PendingLaunch);
  return {
    ...pending,
    finish: () =>
      writeLocalStorageValue(
        key,
        (current) => (current?.commandId === pending.commandId ? null : current),
        null,
        PendingLaunch,
      ),
  };
}
