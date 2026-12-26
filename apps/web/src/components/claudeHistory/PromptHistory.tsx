import { studioModule } from "../claudeNotice/StudioErrorBoundary";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { StudioPrompt } from "@t3tools/contracts/studio";
import { useNavigate } from "@tanstack/react-router";
import * as Schema from "effect/Schema";
import { msg, useGT, useMessages } from "gt-react";
import { CheckIcon, ChevronDownIcon, ChevronRightIcon, CopyIcon } from "lucide-react";
import { useState } from "react";

import { useCopyToClipboard } from "../../hooks/useCopyToClipboard";
import { useLocalStorage } from "../../hooks/useLocalStorage";
import { useRightPanelStore } from "../../rightPanelStore";
import { useThreadShell } from "../../state/entities";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { buildThreadRouteParams } from "../../threadRoutes";
import { revealMessage } from "../claudeSearch/reveal";
import { formatTimestamp } from "../claudeSoftware/format";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { highlightParts, promptExcerpt } from "./highlight";

function Copy({ text }: { readonly text: string }) {
  const gt = useGT();
  const { copyToClipboard, isCopied } = useCopyToClipboard({
    target: {
      target: "Prompt",
      unavailableMessage: msg("Clipboard API is unavailable while copying the prompt."),
      failureMessage: msg("Failed to copy the prompt to the clipboard."),
    },
  });
  return (
    <span className="absolute end-1 top-1 opacity-0 focus-within:opacity-100 group-hover/prompt:opacity-100 pointer-coarse:opacity-100">
      <Button
        type="button"
        size="icon-xs"
        variant="ghost"
        data-tip={isCopied ? gt`Copied` : gt`Copy`}
        aria-label={isCopied ? gt`Copied` : gt`Copy the prompt`}
        onClick={() => copyToClipboard(text, undefined)}
      >
        {isCopied ? <CheckIcon /> : <CopyIcon />}
      </Button>
    </span>
  );
}

interface HistoryProps {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly projectId: ProjectId;
  /** A draft has no discussion yet, so only the project's prompts are listed. */
  readonly isServerThread: boolean;
}

function List(props: HistoryProps) {
  const gt = useGT();
  const navigate = useNavigate();
  const [chosen, setChosen] = useState<"thread" | "project">("thread");
  const [query, setQuery] = useState("");
  const scope = props.isServerThread ? chosen : "project";
  const threadRef = scopeThreadRef(props.environmentId, props.threadId);
  const sentAt = useThreadShell(threadRef)?.latestUserMessageAt;
  const history = useEnvironmentQuery(
    serverEnvironment.studioPromptHistory({
      environmentId: props.environmentId,
      input: {
        scope,
        id: scope === "thread" ? props.threadId : props.projectId,
        revision: String(sentAt ?? ""),
      },
    }),
    useMessages(),
  );
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const prompts = (history.data?.prompts ?? []).filter((prompt) => {
    const text = prompt.text.toLowerCase();
    return words.every((word) => text.includes(word));
  });

  const jump = (prompt: StudioPrompt) => {
    const ref = scopeThreadRef(props.environmentId, prompt.threadId as ThreadId);
    // A floating card would hide the message it points at.
    useRightPanelStore.getState().setThreadPanelOpen(threadRef, "popover", false);
    revealMessage(scopedThreadKey(ref), prompt.messageId);
    if (prompt.threadId !== props.threadId) {
      void navigate({ to: "/$environmentId/$threadId", params: buildThreadRouteParams(ref) });
    }
  };

  return (
    <div className="flex flex-col gap-1.5">
      <Input
        size="sm"
        type="search"
        aria-label={gt`Search a prompt…`}
        placeholder={gt`Search a prompt…`}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {props.isServerThread ? (
        <div role="group" aria-label={gt`History scope`} className="flex gap-1">
          {(["thread", "project"] as const).map((entry) => (
            <Button
              key={entry}
              type="button"
              size="xs"
              variant={scope === entry ? "secondary" : "ghost"}
              aria-pressed={scope === entry}
              className="flex-1"
              onClick={() => setChosen(entry)}
            >
              {entry === "thread" ? gt`Discussion` : gt`Project`}
            </Button>
          ))}
        </div>
      ) : null}
      {history.error ? (
        <p className="text-destructive-foreground text-xs">{history.error}</p>
      ) : history.isPending && !history.data ? (
        <p className="text-muted-foreground text-xs">{gt`Loading…`}</p>
      ) : prompts.length === 0 ? (
        <p className="text-muted-foreground text-xs">{gt`No prompt found.`}</p>
      ) : null}
      <ol className="flex max-h-72 flex-col gap-1 overflow-y-auto">
        {prompts.map((prompt) => (
          <li key={prompt.messageId} className="group/prompt relative shrink-0">
            <button
              type="button"
              onClick={() => jump(prompt)}
              className="flex w-full flex-col gap-0.5 rounded-md border border-border bg-background p-1.5 text-start hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
              <span className="flex gap-2 pe-6 text-2xs text-muted-foreground">
                <span className="shrink-0 font-medium text-primary tabular-nums">
                  #{prompt.number}
                </span>
                <span className="shrink-0 tabular-nums">{formatTimestamp(prompt.at)}</span>
                {scope === "project" ? (
                  <span className="min-w-0 truncate">{prompt.threadTitle}</span>
                ) : null}
              </span>
              <span dir="auto" className="line-clamp-2 break-words text-xs">
                {highlightParts(promptExcerpt(prompt.text, words), words).map((part) =>
                  part.hit ? (
                    <mark key={part.at} className="rounded-xs bg-primary/35 text-foreground">
                      {part.text}
                    </mark>
                  ) : (
                    part.text
                  ),
                )}
              </span>
            </button>
            <Copy text={prompt.text} />
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Every request the user sent, under the thread details. Read only while it is unfolded. */
function PromptHistoryModule(props: HistoryProps) {
  const gt = useGT();
  const [open, setOpen] = useLocalStorage("t3code:prompt-history-open", false, Schema.Boolean);
  return (
    <section className="flex flex-col gap-1.5 border-t p-2" data-prompt-history="">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex items-center gap-1 rounded text-muted-foreground text-xs hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        {open ? (
          <ChevronDownIcon className="size-3.5" />
        ) : (
          <ChevronRightIcon className="size-3.5" />
        )}
        {gt`Prompt history`}
      </button>
      {open ? <List key={props.threadId} {...props} /> : null}
    </section>
  );
}

export const PromptHistory = studioModule("PromptHistory", PromptHistoryModule);
