import { useGT } from "gt-react";
import { useRef, useState } from "react";

import { beginTaskSave } from "./workspace";

export function useWorkspaceAction(owner?: "task") {
  const gt = useGT();
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError(null);
    const release = owner === "task" ? beginTaskSave() : null;
    try {
      await action();
    } catch (cause) {
      setError(
        cause instanceof Error && cause.message
          ? cause.message
          : gt`The request failed. Check the connection and try again.`,
      );
    }
    release?.();
    lock.current = false;
    setBusy(false);
  }
  return { busy, error, run };
}
