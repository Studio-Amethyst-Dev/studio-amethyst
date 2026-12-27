import { studioModule } from "../claudeNotice/StudioErrorBoundary";
import { scopeProjectRef, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { StudioProjectContext } from "@t3tools/contracts/studio";
import { useNavigate } from "@tanstack/react-router";
import { useGT, useLocale, useMessages } from "gt-react";
import { DownloadIcon, NotebookPenIcon, SettingsIcon, Trash2Icon } from "lucide-react";
import { useRef, useState } from "react";

import { isElectron } from "../../env";
import { useHandleNewThread } from "../../hooks/useHandleNewThread";
import { useThreadActions } from "../../hooks/useThreadActions";
import { useProjects, useQuietThreadShells } from "../../state/entities";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { buildThreadRouteParams } from "../../threadRoutes";
import { Button } from "../ui/button";
import { TabStrip } from "../claudeTabs/TabStrip";
import { Dialog, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "../ui/dialog";
import { Input } from "../ui/input";
import { Spinner } from "../ui/spinner";
import { Textarea } from "../ui/textarea";
import { toastManager } from "../ui/toast";
import { WorkspacePageContainer } from "../WorkspacePageContainer";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { downloadText, textFileName } from "./documents";
import { ProjectDocuments } from "./ProjectDocuments";
import { setQuickStart } from "./quickStart";

function ProjectPageModule(props: {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
}) {
  const gt = useGT();
  const locale = useLocale();
  const navigate = useNavigate();
  const { handleNewThread } = useHandleNewThread();
  const project = useProjects().find(
    (entry) => entry.environmentId === props.environmentId && entry.id === props.projectId,
  );
  const threads = useQuietThreadShells();
  const { confirmAndDeleteThread } = useThreadActions();
  const loadTranscript = useAtomCommand(serverEnvironment.studioTranscript, {
    reportFailure: false,
  });
  const [dedicated, setDedicated] = useState<{ id: ThreadId; title: string } | null>(null);
  const [prompt, setPrompt] = useState("");
  const [query, setQuery] = useState("");
  // A discussion is previewed by the last request sent in it, listed oldest first.
  const history = useEnvironmentQuery(
    serverEnvironment.studioPromptHistory({
      environmentId: props.environmentId,
      input: { scope: "project", id: props.projectId },
    }),
    useMessages(),
  );
  const previews = new Map(
    (history.data?.prompts ?? []).map((sent) => [sent.threadId, sent.text.slice(0, 300)]),
  );

  if (!project) {
    return (
      <WorkspacePageContainer>
        <p className="text-muted-foreground text-sm">{gt`This project is not available yet.`}</p>
      </WorkspacePageContainer>
    );
  }

  const start = async () => {
    const text = prompt.trim();
    if (text === "") return;
    const opened = await handleNewThread(scopeProjectRef(props.environmentId, props.projectId), {
      prompt: text,
    });
    if (opened) setQuickStart(opened.draftId);
  };

  const report = (title: string, result: Parameters<typeof squashAtomCommandFailure>[0]) => {
    const cause = squashAtomCommandFailure(result);
    toastManager.add({
      type: "error",
      title,
      description: cause instanceof Error ? cause.message : String(cause),
    });
  };
  const downloadDiscussion = async (threadId: ThreadId) => {
    const result = await loadTranscript({
      environmentId: props.environmentId,
      input: { threadId },
    });
    if (result._tag === "Failure") {
      report(gt`The discussion was not downloaded.`, result);
      return;
    }
    const { title, messages } = result.value;
    const text = messages
      .map((message) => `[${message.at}] ${message.role}\n${message.text}`)
      .join("\n\n");
    downloadText(textFileName(title), `${title}\n\n${text}\n`);
  };

  const wanted = query.trim().toLowerCase();
  const listed = threads
    .filter(
      (thread) =>
        thread.environmentId === props.environmentId &&
        thread.projectId === props.projectId &&
        thread.archivedAt == null &&
        thread.lineage.parentThreadId === null &&
        `${thread.title} ${previews.get(thread.id) ?? ""}`.toLowerCase().includes(wanted),
    )
    .toSorted((left, right) => right.updatedAt.localeCompare(left.updatedAt));
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });

  return (
    <div className="flex h-full min-h-0 w-full flex-col">
      {/* Clears the window buttons and the closed sidebar's toggle. */}
      <WorkspacePageHeader electron={isElectron} />
      <TabStrip kind="project" environmentId={props.environmentId} id={props.projectId} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <WorkspacePageContainer width="expanded">
          <header className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <h1 className="truncate font-semibold text-2xl">{project.title}</h1>
              <p className="truncate text-muted-foreground text-xs">{project.workspaceRoot}</p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                void navigate({
                  to: "/settings/projects",
                  search: {
                    project: `${props.environmentId}:${props.projectId}`,
                    machine: undefined,
                  },
                })
              }
            >
              <SettingsIcon />
              {gt`Project settings`}
            </Button>
          </header>

          <section
            data-feature="project-start"
            className="flex flex-col gap-2 rounded-xl border bg-card p-3"
          >
            <Textarea
              rows={3}
              aria-label={gt`Start a new discussion in this project`}
              placeholder={gt`Start a new discussion in this project`}
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing)
                  return;
                event.preventDefault();
                void start();
              }}
            />
            <Button
              type="button"
              size="sm"
              className="self-end"
              disabled={prompt.trim() === ""}
              onClick={() => void start()}
            >
              {gt`Start discussion`}
            </Button>
          </section>

          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
            <section className="flex min-w-0 flex-col gap-2">
              <h2 className="font-medium text-primary">{gt`Discussions`}</h2>
              <Input
                size="sm"
                type="search"
                aria-label={gt`Search discussions`}
                placeholder={gt`Search discussions`}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              <ul className="flex flex-col gap-1">
                {listed.map((thread) => (
                  <li key={thread.id} className="flex items-center gap-1">
                    <button
                      type="button"
                      className="flex min-w-0 flex-1 flex-col gap-0.5 rounded-lg border bg-card px-3 py-2 text-start hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                      onClick={() =>
                        void navigate({
                          to: "/$environmentId/$threadId",
                          params: buildThreadRouteParams(
                            scopeThreadRef(thread.environmentId, thread.id),
                          ),
                        })
                      }
                    >
                      <span className="flex items-baseline gap-2">
                        <span className="min-w-0 flex-1 truncate font-medium text-sm">
                          {thread.title}
                        </span>
                        <span className="shrink-0 text-muted-foreground text-xs">
                          {date.format(Date.parse(thread.updatedAt))}
                        </span>
                      </span>
                      {previews.has(thread.id) ? (
                        <span className="line-clamp-2 text-muted-foreground text-xs">
                          {previews.get(thread.id)}
                        </span>
                      ) : null}
                    </button>
                    <Button
                      type="button"
                      size="icon-xs"
                      variant="ghost"
                      data-tip={gt`Instructions`}
                      aria-label={gt`Instructions for ${{ title: thread.title }}`}
                      data-feature="discussion-actions"
                      onClick={() => setDedicated({ id: thread.id, title: thread.title })}
                    >
                      <NotebookPenIcon />
                    </Button>
                    <Button
                      type="button"
                      size="icon-xs"
                      variant="ghost"
                      data-tip={gt`Download .txt`}
                      aria-label={gt`Download ${{ title: thread.title }} as text`}
                      onClick={() => void downloadDiscussion(thread.id)}
                    >
                      <DownloadIcon />
                    </Button>
                    <Button
                      type="button"
                      size="icon-xs"
                      variant="ghost"
                      data-tip={gt`Delete`}
                      aria-label={gt`Delete ${{ name: thread.title }}`}
                      onClick={() =>
                        void confirmAndDeleteThread(
                          scopeThreadRef(thread.environmentId, thread.id),
                          thread.title,
                        ).then((result) => {
                          if (result._tag === "Failure") {
                            report(gt`The discussion was not deleted.`, result);
                          }
                        })
                      }
                    >
                      <Trash2Icon />
                    </Button>
                  </li>
                ))}
              </ul>
              {listed.length === 0 ? (
                <p className="text-muted-foreground text-sm">{gt`No discussion yet.`}</p>
              ) : null}
            </section>
            <ProjectContextPanel
              environmentId={props.environmentId}
              projectId={props.projectId}
              cwd={project.workspaceRoot}
            />
          </div>
        </WorkspacePageContainer>
      </div>
      <Dialog open={dedicated !== null} onOpenChange={(open) => !open && setDedicated(null)}>
        <DialogPopup className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{gt`Instructions for ${{ title: dedicated?.title ?? "" }}`}</DialogTitle>
          </DialogHeader>
          <DialogPanel>
            {dedicated ? (
              <ThreadInstructions
                key={dedicated.id}
                environmentId={props.environmentId}
                projectId={props.projectId}
                thread={dedicated}
                close={() => setDedicated(null)}
              />
            ) : null}
          </DialogPanel>
        </DialogPopup>
      </Dialog>
    </div>
  );
}

/** Text the agent receives in this one discussion, on top of the project's. */
function ThreadInstructions(props: {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
  readonly thread: { readonly id: ThreadId; readonly title: string };
  readonly close: () => void;
}) {
  const gt = useGT();
  const saved = useEnvironmentQuery(
    serverEnvironment.studioProjectContext({
      environmentId: props.environmentId,
      input: { projectId: props.projectId },
    }),
    useMessages(),
  );
  const save = useAtomCommand(serverEnvironment.saveStudioProjectContext, { reportFailure: false });
  // Untouched, the field shows what is saved.
  const [edited, setEdited] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  if (saved.data === null) {
    return saved.error === null ? (
      <Spinner aria-label={gt`Working…`} />
    ) : (
      <p role="alert" className="text-destructive text-sm">
        {saved.error}
      </p>
    );
  }
  const text = edited ?? saved.data.threadInstructions?.[props.thread.id] ?? "";

  const write = async (instructions: string) => {
    setBusy(true);
    const result = await save({
      environmentId: props.environmentId,
      input: { projectId: props.projectId, thread: { threadId: props.thread.id, instructions } },
    });
    setBusy(false);
    if (result._tag === "Success") {
      // The cached answer would otherwise show the earlier text for a while.
      saved.refresh();
      props.close();
    } else {
      const cause = squashAtomCommandFailure(result);
      setProblem(cause instanceof Error ? cause.message : String(cause));
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <Textarea
        rows={10}
        maxLength={20_000}
        aria-label={gt`Instructions for this discussion`}
        value={text}
        onChange={(event) => setEdited(event.target.value)}
      />
      {problem ? (
        <p role="alert" className="text-destructive text-sm">
          {problem}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" disabled={busy} onClick={() => void write(text)}>
          {gt`Save`}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={text.trim() === ""}
          onClick={() => downloadText(textFileName(props.thread.title), text)}
        >
          <DownloadIcon />
          {gt`Download .txt`}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={busy || text === ""}
          onClick={() => void write("")}
        >
          <Trash2Icon />
          {gt`Delete`}
        </Button>
      </div>
    </div>
  );
}

function ProjectContextPanel(props: {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
  readonly cwd: string;
}) {
  const gt = useGT();
  const saved = useEnvironmentQuery(
    serverEnvironment.studioProjectContext({
      environmentId: props.environmentId,
      input: { projectId: props.projectId },
    }),
    useMessages(),
  );
  if (saved.data === null) {
    return saved.error === null ? (
      <Spinner aria-label={gt`Working…`} />
    ) : (
      <p role="alert" className="text-destructive text-sm">
        {saved.error}
      </p>
    );
  }
  return (
    <ContextEditor key={props.projectId} {...props} initial={saved.data} onSaved={saved.refresh} />
  );
}

function ContextEditor(props: {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
  readonly cwd: string;
  readonly initial: StudioProjectContext;
  /** Brings the cached copy up to date for the next visit. */
  readonly onSaved: () => void;
}) {
  const gt = useGT();
  const save = useAtomCommand(serverEnvironment.saveStudioProjectContext, { reportFailure: false });
  const [context, setContext] = useState(props.initial);
  const [status, setStatus] = useState<"idle" | "saving" | "saved">("idle");
  const [uploading, setUploading] = useState(false);
  const uploadingRef = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const latest = useRef(context);
  const unsaved = useRef(false);

  const flush = async () => {
    window.clearTimeout(timer.current);
    if (!unsaved.current) return;
    // A save sent now would not know the files being added and would delete them.
    if (uploadingRef.current) {
      timer.current = window.setTimeout(() => void flush(), 500);
      return;
    }
    unsaved.current = false;
    setStatus("saving");
    const result = await save({
      environmentId: props.environmentId,
      input: { projectId: props.projectId, ...latest.current },
    });
    if (result._tag === "Failure") {
      unsaved.current = true;
      setStatus("idle");
      const cause = squashAtomCommandFailure(result);
      toastManager.add({
        type: "error",
        title: gt`The project instructions were not saved.`,
        description: cause instanceof Error ? cause.message : String(cause),
      });
    } else {
      setStatus("saved");
      props.onSaved();
    }
  };
  const change = (patch: Partial<StudioProjectContext>, delayMs: number) => {
    const next = { ...latest.current, ...patch };
    latest.current = next;
    unsaved.current = true;
    setContext(next);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), delayMs);
  };

  const upload = async (files: ReadonlyArray<{ name: string; contentBase64: string }>) => {
    await flush();
    uploadingRef.current = true;
    setUploading(true);
    // One at a time, so no message to the environment grows too large.
    for (const file of files) {
      const result = await save({
        environmentId: props.environmentId,
        input: { projectId: props.projectId, ...latest.current, files: [file] },
      });
      if (result._tag === "Failure") {
        const cause = squashAtomCommandFailure(result);
        toastManager.add({
          type: "error",
          title: gt`The document was not added.`,
          description: cause instanceof Error ? cause.message : String(cause),
        });
        break;
      }
      const { documents, addedAt } = result.value;
      latest.current = { ...latest.current, documents, addedAt };
      setContext(latest.current);
    }
    uploadingRef.current = false;
    setUploading(false);
    props.onSaved();
  };

  return (
    <aside className="flex min-w-0 flex-col gap-4">
      <section
        data-feature="project-instructions"
        className="flex flex-col gap-2 rounded-lg border bg-card p-3"
      >
        <h2 className="font-medium text-primary">{gt`Project instructions`}</h2>
        <p className="text-muted-foreground text-xs">
          {gt`Given to the agent in every discussion of this project, and saved as you type.`}
        </p>
        <Textarea
          rows={8}
          maxLength={20_000}
          aria-label={gt`Project instructions`}
          value={context.instructions}
          onChange={(event) => change({ instructions: event.target.value }, 800)}
          onBlur={() => void flush()}
        />
        <div className="flex gap-2">
          <Button
            type="button"
            size="xs"
            variant="outline"
            disabled={context.instructions.trim() === ""}
            onClick={() => downloadText("instructions.txt", context.instructions)}
          >
            <DownloadIcon />
            {gt`Download .txt`}
          </Button>
          <Button
            type="button"
            size="icon-xs"
            variant="ghost"
            disabled={context.instructions === ""}
            data-tip={gt`Delete`}
            aria-label={gt`Delete the project instructions`}
            onClick={() => change({ instructions: "" }, 0)}
          >
            <Trash2Icon />
          </Button>
        </div>
        <p role="status" className="text-muted-foreground text-xs">
          {status === "saving" ? gt`Saving…` : status === "saved" ? gt`Saved` : ""}
        </p>
      </section>
      <ProjectDocuments
        environmentId={props.environmentId}
        cwd={props.cwd}
        context={context}
        busy={uploading}
        onAddPath={(path) =>
          change(
            {
              documents: [...context.documents, path],
              addedAt: { ...context.addedAt, [path]: new Date().toISOString() },
            },
            0,
          )
        }
        onRemove={(path) =>
          change({ documents: context.documents.filter((other) => other !== path) }, 0)
        }
        onUpload={(files) => void upload(files)}
      />
    </aside>
  );
}

export const ProjectPage = studioModule("ProjectPage", ProjectPageModule);
