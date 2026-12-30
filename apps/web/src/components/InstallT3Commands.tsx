import { T } from "gt-react";
import { cn } from "~/lib/utils";

import { CommandBlock } from "./CommandBlock";

/** Always name the private launcher so an existing t3 on PATH stays untouched. */
export function InstallT3Commands({
  command,
  className,
}: {
  readonly command: string;
  readonly className?: string;
}) {
  const args = command.replace(/^t3\s+/, "");
  return (
    <div className={cn("space-y-2", className)}>
      <p className="text-xs text-muted-foreground">
        <T>Open the Yamare desktop app once on the computer you want to connect.</T>
      </p>
      <p className="text-xs text-muted-foreground">macOS, Linux</p>
      <CommandBlock command={`~/.yamare/bin/t3 ${args}`} />
      <p className="text-xs text-muted-foreground">Windows (PowerShell)</p>
      <CommandBlock command={`& "$HOME\\.yamare\\bin\\t3.cmd" ${args}`} />
    </div>
  );
}
