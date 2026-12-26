import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { StudioProjectContext } from "@t3tools/contracts/studio";
import { useGT } from "gt-react";
import { Trash2Icon } from "lucide-react";
import { useRef, useState } from "react";

import { useProjectEntriesQuery } from "../files/projectFilesQueryState";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { toastManager } from "../ui/toast";
import { addedStamp, fileNameOf, isAbsolutePath } from "./documents";

const MAX_DOCUMENTS = 50;
const MAX_FILE_BYTES = 5_000_000;
const SUGGESTIONS = 8;

const base64Of = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

export function ProjectDocuments(props: {
  readonly environmentId: EnvironmentId;
  readonly cwd: string;
  readonly context: StudioProjectContext;
  readonly busy: boolean;
  readonly onAddPath: (path: string) => void;
  readonly onRemove: (path: string) => void;
  readonly onUpload: (files: ReadonlyArray<{ name: string; contentBase64: string }>) => void;
}) {
  const gt = useGT();
  const { documents, addedAt } = props.context;
  const [typed, setTyped] = useState("");
  const [dragging, setDragging] = useState(false);
  const browse = useRef<HTMLInputElement>(null);
  const entries = useProjectEntriesQuery(props.environmentId, props.cwd);
  const full = documents.length >= MAX_DOCUMENTS;

  const wanted = typed.trim().toLowerCase();
  const suggestions =
    wanted === ""
      ? []
      : (entries.data?.entries ?? [])
          .filter(
            (entry) =>
              entry.kind === "file" &&
              !documents.includes(entry.path) &&
              entry.path.toLowerCase().includes(wanted),
          )
          .slice(0, SUGGESTIONS);

  const add = (path: string) => {
    if (full || documents.includes(path)) return;
    props.onAddPath(path);
    setTyped("");
  };
  const addTyped = () => {
    // Windows' "Copy as path" wraps the path in quotes.
    const path = typed.trim().replace(/^"(.*)"$/, "$1");
    if (isAbsolutePath(path)) add(path);
    else if (suggestions[0]) add(suggestions[0].path);
  };

  const upload = async (picked: ReadonlyArray<File>) => {
    const accepted = picked.filter((file) => file.size <= MAX_FILE_BYTES);
    if (accepted.length < picked.length) {
      toastManager.add({ type: "error", title: gt`A document can weigh 5 MB at most.` });
    }
    const files = [];
    for (const file of accepted.slice(0, MAX_DOCUMENTS - documents.length)) {
      try {
        files.push({ name: file.name, contentBase64: await base64Of(file) });
      } catch {
        toastManager.add({ type: "error", title: gt`${{ name: file.name }} could not be read.` });
      }
    }
    if (files.length > 0) props.onUpload(files);
  };

  return (
    <section
      data-feature="project-documents"
      className={`flex flex-col gap-2 rounded-lg border bg-card p-3 ${dragging ? "border-primary" : ""}`}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        setDragging(false);
        void upload([...event.dataTransfer.files]);
      }}
    >
      <h2 className="font-medium text-primary">{gt`Added documents`}</h2>
      <form
        className="flex gap-1"
        onSubmit={(event) => {
          event.preventDefault();
          addTyped();
        }}
      >
        <Input
          size="sm"
          className="min-w-0 flex-1"
          aria-label={gt`File path or search`}
          placeholder={gt`File path or search`}
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
        />
        <Button type="submit" size="sm" variant="outline" disabled={wanted === "" || full}>
          {gt`Add`}
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={props.busy || full}
          onClick={() => browse.current?.click()}
        >
          {gt`Browse…`}
        </Button>
        <input
          ref={browse}
          type="file"
          multiple
          hidden
          onChange={(event) => {
            void upload([...(event.target.files ?? [])]);
            event.target.value = "";
          }}
        />
      </form>
      {suggestions.length > 0 ? (
        <ul className="flex flex-col rounded-md border">
          {suggestions.map((entry) => (
            <li key={entry.path}>
              <button
                type="button"
                className="w-full truncate rounded px-2 py-0.5 text-start text-xs hover:bg-primary/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                onClick={() => add(entry.path)}
              >
                {entry.path}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="rounded-md border border-dashed px-2 py-3 text-center text-muted-foreground text-xs">
        {props.busy ? gt`Saving…` : gt`Drop files here to add them`}
      </p>
      <ul className="flex flex-col gap-1">
        {documents.map((path) => {
          const name = fileNameOf(path);
          const added = addedStamp(addedAt?.[path]);
          return (
            <li key={path} className="flex items-center gap-2 rounded-md bg-primary/25 ps-2">
              <span className="flex min-w-0 flex-1 items-baseline gap-2">
                <span className="truncate text-sm">{name}</span>
                <span className="shrink-0 text-muted-foreground text-xs tabular-nums">{added}</span>
              </span>
              <Button
                type="button"
                size="icon-xs"
                variant="ghost"
                disabled={props.busy}
                data-tip={gt`Delete`}
                aria-label={gt`Remove ${{ file: name }}`}
                onClick={() => props.onRemove(path)}
              >
                <Trash2Icon />
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
