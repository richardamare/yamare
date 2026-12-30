import { TriangleAlertIcon } from "lucide-react";
import { T, useGT } from "gt-react";

import { Alert, AlertAction, AlertDescription, AlertTitle } from "../ui/alert";
import { Button, InlineButton } from "../ui/button";
import { Skeleton } from "../ui/skeleton";

export function TunnelUsageSkeleton() {
  return <Skeleton aria-hidden shape="pill" className="h-4 w-32" />;
}

/** Self-hosted relays may change the limit. Only show a cap the relay actually reported. */
export function TunnelUsage({
  used,
  limit,
  onManageTunnels,
}: {
  readonly used: number;
  readonly limit?: number | null;
  readonly onManageTunnels?: (() => void) | null;
}) {
  const gt = useGT();
  return (
    <div className="flex max-w-sm items-baseline justify-between gap-3 text-xs">
      <span className="tabular-nums">
        {limit == null ? (
          <>
            <T>Active tunnels</T> <span className="font-medium">{used}</span>
          </>
        ) : (
          gt`${{ used }} of ${{ limit }} tunnels in use`
        )}
      </span>
      {onManageTunnels ? (
        <InlineButton onClick={onManageTunnels}>
          <T>Manage tunnels</T>
        </InlineButton>
      ) : null}
    </div>
  );
}

export function TunnelLimitAlert({
  onManageTunnels,
}: {
  readonly onManageTunnels: (() => void) | null;
}) {
  return (
    <Alert variant="warning">
      <TriangleAlertIcon />
      <AlertTitle>
        <T>Tunnel limit reached</T>
      </AlertTitle>
      <AlertDescription>
        <T>Switch to Tailscale or deregister an environment you no longer use.</T>
      </AlertDescription>
      {onManageTunnels ? (
        <AlertAction>
          <Button size="sm" variant="outline" onClick={onManageTunnels}>
            <T>Manage tunnels</T>
          </Button>
        </AlertAction>
      ) : null}
    </Alert>
  );
}
