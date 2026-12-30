import { T, useGT } from "gt-react";
import { Button } from "~/components/ui/button";

export function RoleStarters({
  choose,
}: {
  choose: (label: string, role: string, isolated: boolean) => void;
}) {
  const gt = useGT();
  return (
    <div className="flex flex-wrap items-center gap-1">
      <span className="me-1 text-xs text-muted-foreground">
        <T>Start from a role</T>
      </span>
      {[
        {
          label: gt`Developer`,
          isolated: true,
          role: gt`Implement the requested change. Keep the scope narrow, run focused checks and report what changed, what passed and what remains uncertain.`,
        },
        {
          label: gt`Reviewer`,
          isolated: false,
          role: gt`Review the requested work independently. Leave files unchanged. Verify the claims and report concrete findings with evidence and any remaining gaps.`,
        },
        {
          label: gt`Researcher`,
          isolated: false,
          role: gt`Research the question using the available sources. Leave files unchanged. Separate facts from assumptions, cite the evidence and identify the next decision.`,
        },
      ].map(({ label, role, isolated }) => (
        <Button
          key={label}
          type="button"
          size="xs-pill"
          variant="outline"
          onClick={() => choose(label, role, isolated)}
        >
          {label}
        </Button>
      ))}
    </div>
  );
}
