import { scopedProjectKey } from "@t3tools/client-runtime/environment";
import { lazy, Suspense } from "react";
import { useWorkspace } from "./workspace";

const WorkspaceDialog = lazy(() => import("./WorkspaceDialog"));
const TaskDock = lazy(() => import("./TaskDock"));

export function WorkspaceSurfaces() {
  const { dialog, dock } = useWorkspace();
  return (
    <>
      {dock && (
        <Suspense>
          <TaskDock key={dock.all ? "overview" : scopedProjectKey(dock.ref)} dock={dock} />
        </Suspense>
      )}
      {dialog && (
        <Suspense>
          <WorkspaceDialog
            key={dialog.kind === "new" ? dialog.environmentId : scopedProjectKey(dialog.ref)}
            dialog={dialog}
          />
        </Suspense>
      )}
    </>
  );
}
