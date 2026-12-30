import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import ChatMarkdown from "~/components/ChatMarkdown";

/** Use the same thread links, copying and Markdown rules as the original conversation. */
export function TaskResult({
  environmentId,
  threadId,
  text,
}: {
  environmentId: EnvironmentId;
  threadId: ThreadId | null;
  text: string;
}) {
  return (
    <div className="max-h-56 min-w-0 overflow-auto text-sm select-text wrap-anywhere">
      <ChatMarkdown
        text={text}
        cwd={undefined}
        environmentId={environmentId}
        threadRef={threadId ? scopeThreadRef(environmentId, threadId) : undefined}
        parseRawHtml={false}
        previewMarkdownFences={false}
        headingLevelOffset={3}
      />
    </div>
  );
}
