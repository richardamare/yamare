import { useGT } from "gt-react";
import { ArrowLeftIcon } from "lucide-react";
import { Button } from "~/components/ui/button";

export function TaskHeading({
  title,
  busy,
  close,
}: {
  title: string;
  busy: boolean;
  close: () => void;
}) {
  const gt = useGT();
  return (
    <div className="flex items-center gap-1">
      <Button
        size="icon-sm"
        variant="ghost-muted"
        aria-label={gt`Back to tasks`}
        disabled={busy}
        onClick={close}
      >
        <ArrowLeftIcon />
      </Button>
      <h3 className="text-sm font-semibold">{title}</h3>
    </div>
  );
}
