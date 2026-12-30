import { T } from "gt-react";
import { useState, type ReactNode } from "react";

import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { Button } from "~/components/ui/button";
import { Dialog, DialogPopup } from "~/components/ui/dialog";

/** Escape, the close control and outside clicks should never silently erase a draft. */
export function EditorDialog({
  busy = false,
  dirty = false,
  close,
  children,
}: {
  busy?: boolean;
  dirty?: boolean;
  close: () => void;
  children: ReactNode;
}) {
  const [confirming, setConfirming] = useState(false);
  return (
    <Dialog
      open
      onOpenChange={(open, details) => {
        if (open) return;
        if (!busy && !dirty && !confirming) return close();
        details.cancel();
        if (!busy && dirty) setConfirming(true);
      }}
    >
      <DialogPopup className="max-w-[34rem]" showCloseButton={!busy}>
        {children}
      </DialogPopup>
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <T>Discard changes?</T>
            </AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="outline" />}>
              <T>Keep editing</T>
            </AlertDialogClose>
            <Button variant="destructive" onClick={close} disabled={busy}>
              <T>Discard changes</T>
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
    </Dialog>
  );
}
