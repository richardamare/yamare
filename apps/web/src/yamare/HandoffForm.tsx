import { handoffBrief } from "@t3tools/client-runtime/yamare/worker-tasks";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ProjectSpaceTask } from "@t3tools/contracts/projectSpace";
import { T, useGT } from "gt-react";
import { useState, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Textarea } from "~/components/ui/textarea";
import { TaskHeading } from "./TaskHeading";

const HANDOFF_LIMIT = 24_000;

export function HandoffForm({
  environmentId,
  entries,
  busy,
  disabled,
  close,
  notice,
  send,
}: {
  environmentId: EnvironmentId;
  entries: readonly ProjectSpaceTask[];
  busy: boolean;
  disabled: boolean;
  close: () => void;
  notice: ReactNode;
  send: (text: string) => void;
}) {
  const gt = useGT();
  const [selected, setSelected] = useState<readonly string[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const tasks = entries.filter((task) => selected.includes(task.id));
  const brief = editing ?? (tasks.length ? handoffBrief(tasks, environmentId) : "");
  const tooLong = brief.length > HANDOFF_LIMIT;
  return (
    <div className="space-y-4 p-2">
      <TaskHeading title={gt`Prepare handoff`} busy={busy} close={close} />
      <p className="text-sm text-muted-foreground">
        <T>
          Choose the notes, evidence and links to share with this coordinator. Review the message
          before sending.
        </T>
      </p>
      {editing === null && (
        <fieldset className="max-h-60 space-y-1 overflow-y-auto" disabled={busy}>
          {entries.map((task) => (
            <label
              key={task.id}
              className="flex cursor-pointer items-start gap-2 rounded-lg p-2 text-sm hover:bg-muted/70"
            >
              <input
                type="checkbox"
                className="mt-1"
                checked={selected.includes(task.id)}
                onChange={(event) =>
                  setSelected(
                    event.target.checked
                      ? [...selected, task.id]
                      : selected.filter((id) => id !== task.id),
                  )
                }
              />
              <span className="min-w-0 wrap-anywhere">{task.title}</span>
            </label>
          ))}
        </fieldset>
      )}
      {tasks.length > 0 && (
        <label className="grid gap-1.5 text-sm font-medium">
          <T>Handoff message</T>
          <Textarea
            aria-label={gt`Handoff message`}
            rows={10}
            value={brief}
            readOnly={editing === null}
            disabled={busy}
            onChange={(event) => setEditing(event.target.value)}
          />
        </label>
      )}
      {tasks.length > 0 && (
        <Button
          variant="outline"
          size="xs"
          disabled={busy}
          onClick={() => setEditing(editing === null ? brief : null)}
        >
          {editing === null ? gt`Edit message` : gt`Discard edits and reselect`}
        </Button>
      )}
      {tooLong && (
        <p role="alert" className="text-sm text-destructive">
          <T>Shorten the message or select fewer tasks.</T>
        </p>
      )}
      {notice}
      <div className="flex flex-wrap justify-end gap-2">
        <Button size="sm" variant="ghost-muted" disabled={busy} onClick={close}>
          <T>Cancel</T>
        </Button>
        <Button
          size="sm"
          disabled={disabled || !brief.trim() || tooLong}
          onClick={() => send(brief)}
        >
          {busy ? gt`Working…` : gt`Send handoff`}
        </Button>
      </div>
    </div>
  );
}
