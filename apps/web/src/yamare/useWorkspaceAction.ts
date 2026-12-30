import { useGT } from "gt-react";
import { useRef, useState } from "react";

export function useWorkspaceAction() {
  const gt = useGT();
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (cause) {
      setError(
        cause instanceof Error && cause.message
          ? cause.message
          : gt`The request failed. Check the connection and try again.`,
      );
    }
    lock.current = false;
    setBusy(false);
  }
  return { busy, error, run };
}
