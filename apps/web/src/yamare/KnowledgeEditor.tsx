import {
  PROJECT_SPACE_KNOWLEDGE_MAX_DOCUMENTS as maxDocuments,
  PROJECT_SPACE_KNOWLEDGE_MAX_TOTAL_CHARS as maxChars,
  PROJECT_SPACE_TITLE_MAX_CHARS as maxTitle,
  type ProjectSpaceKnowledge,
} from "@t3tools/contracts/projectSpace";
import { T, useGT } from "gt-react";
import { FileTextIcon, PaperclipIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useRef, useState } from "react";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Textarea } from "~/components/ui/textarea";
import { randomUUID } from "~/lib/utils";
import { useWorkspaceAction } from "./useWorkspaceAction";

type Docs = readonly ProjectSpaceKnowledge[];

const total = (docs: Docs) =>
  docs.reduce((sum, doc) => sum + doc.title.length + doc.text.length, 0);
export const validKnowledge = (docs: Docs) =>
  docs.length <= maxDocuments &&
  total(docs) <= maxChars &&
  docs.every(
    (doc) =>
      doc.title.trim().length > 0 && doc.title.length <= maxTitle && doc.text.trim().length > 0,
  );

export function KnowledgeEditor({
  docs,
  onChange,
  onReading,
}: {
  docs: Docs;
  onChange: (value: Docs) => void;
  onReading: (reading: boolean) => void;
}) {
  const gt = useGT();
  const inputRef = useRef<HTMLInputElement>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const upload = useWorkspaceAction();
  function add() {
    const id = randomUUID();
    onChange([...docs, { id, title: "", text: "" }]);
    setExpanded(id);
  }
  const readFiles = async (files: File[]) => {
    if (files.length === 0) return;
    if (docs.length + files.length > maxDocuments)
      throw new Error(gt`You can add up to ${{ count: maxDocuments }} documents.`);
    const next = [...docs];
    for (const file of files) {
      if (file.size > 4 * maxChars)
        throw new Error(gt`This file is too large. Add an excerpt instead.`);
      const text = await file.text();
      if (!text.trim() || /[\u0000\ufffd]/u.test(text))
        throw new Error(gt`Choose a nonempty UTF-8 text file.`);
      next.push({ id: randomUUID(), title: file.name.trim().slice(0, maxTitle), text });
      if (total(next) > maxChars)
        throw new Error(
          gt`The project knowledge exceeds ${{ limit: maxChars }} characters. Add an excerpt instead.`,
        );
    }
    onChange(next);
    setExpanded(null);
  };
  return (
    <fieldset className="min-w-0 space-y-2" disabled={upload.busy}>
      <div className="flex flex-wrap items-center gap-1">
        <h3 className="me-auto text-sm font-medium">
          <T>Project knowledge</T>
        </h3>
        <Button
          size="xs"
          variant="ghost-muted"
          type="button"
          onClick={add}
          disabled={docs.length >= maxDocuments}
        >
          <PlusIcon />
          <T>Add text</T>
        </Button>
        <Button
          size="xs"
          variant="outline"
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={docs.length >= maxDocuments}
        >
          <PaperclipIcon />
          <T>Add files</T>
        </Button>
        <input
          hidden
          ref={inputRef}
          multiple
          type="file"
          accept=".txt,.md,.mdx,.csv,.json,.yaml,.yml,.tsv,.rst,.toml,text/*"
          onChange={(event) => {
            const files = Array.from(event.currentTarget.files ?? []);
            event.currentTarget.value = "";
            onReading(true);
            void upload.run(() => readFiles(files)).finally(() => onReading(false));
          }}
        />
      </div>
      {docs.map((doc, index) => {
        const replace = (next: ProjectSpaceKnowledge) => onChange(docs.with(index, next));
        return (
          <div className="rounded-lg border bg-background/60 p-1.5" key={doc.id}>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-expanded={expanded === doc.id}
                className="flex min-w-0 flex-1 items-center gap-2 rounded-md p-1.5 text-start text-sm hover:bg-muted"
                onClick={() => setExpanded(expanded === doc.id ? null : doc.id)}
              >
                <FileTextIcon className="size-4 shrink-0 text-muted-foreground" />
                <span className="truncate">{doc.title || gt`Untitled note`}</span>
              </button>
              <Button
                variant="ghost-muted"
                size="icon-sm"
                type="button"
                aria-label={gt`Remove document`}
                onClick={() => onChange(docs.filter(({ id }) => id !== doc.id))}
              >
                <Trash2Icon />
              </Button>
            </div>
            {expanded === doc.id && (
              <div className="space-y-2 p-1.5">
                <Input
                  aria-label={gt`Document title`}
                  placeholder={gt`Title`}
                  value={doc.title}
                  maxLength={maxTitle}
                  onChange={(e) => replace({ ...doc, title: e.target.value })}
                />
                <Textarea
                  aria-label={gt`Document text`}
                  placeholder={gt`Paste reference material here…`}
                  rows={4}
                  maxLength={maxChars}
                  value={doc.text}
                  onChange={(e) => replace({ ...doc, text: e.target.value })}
                />
              </div>
            )}
          </div>
        );
      })}
      <div className="flex justify-between gap-2 text-xs leading-relaxed text-muted-foreground">
        <p>
          <T>
            Yamare saves a copy of the text. Project agents receive it with your instructions,
            including delegated workers.
          </T>
        </p>
        <span className={total(docs) > maxChars ? "text-destructive" : "tabular-nums"}>
          {total(docs)}/{maxChars}
        </span>
      </div>
      {upload.error && (
        <p role="alert" className="text-sm text-destructive">
          {upload.error}
        </p>
      )}
    </fieldset>
  );
}
