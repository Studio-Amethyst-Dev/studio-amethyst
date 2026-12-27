import { useGT } from "gt-react";
import { DownloadIcon, ExternalLinkIcon, Trash2Icon } from "lucide-react";
import { useEffect, useState } from "react";

import { useCopyToClipboard } from "../../hooks/useCopyToClipboard";
import {
  clearLogs,
  logFileName,
  type LogLevel,
  logLevel,
  logName,
  logText,
  markLogsSeen,
  removeLog,
  useLogStore,
} from "../../studioLogs";
import { STUDIO_GITHUB_URL } from "../../branding";
import { openExternalLink } from "../../openExternalLink";
import { FeedbackButtons } from "../claudeFeedback/FeedbackButtons";
import { openBugReport } from "../claudeFeedback/hub";
import { essentialLogs } from "../claudeFeedback/report";
import { studioModule } from "../claudeNotice/StudioErrorBoundary";
import { downloadText } from "../claudeProject/documents";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Dialog, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "../ui/dialog";
import { closeLogCenter, useLogCenterOpen } from "./hub";

type Filter = "all" | LogLevel;
const FILTERS: ReadonlyArray<Filter> = ["all", "essential", "secondary"];

function LevelBadge({ level }: { readonly level: LogLevel }) {
  const gt = useGT();
  return (
    <span
      className={
        level === "essential"
          ? "shrink-0 rounded-full bg-destructive/25 px-1.5 text-3xs leading-4"
          : "shrink-0 rounded-full bg-muted px-1.5 text-3xs text-muted-foreground leading-4"
      }
    >
      {level === "essential" ? gt`Essential` : gt`Secondary`}
    </span>
  );
}

function LogList() {
  const gt = useGT();
  const { logs } = useLogStore();
  const { copyToClipboard, isCopied } = useCopyToClipboard();
  const [selected, setSelected] = useState(() => useLogCenterOpen.getState().logId);
  const [confirming, setConfirming] = useState<Filter | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const of = (wanted: Filter) =>
    wanted === "all" ? logs : logs.filter((entry) => logLevel(entry) === wanted);
  const wanted = query.trim().toLowerCase();
  const shown = of(filter).filter((entry) =>
    `${logName(entry)} ${entry.summary} ${entry.details}`.toLowerCase().includes(wanted),
  );
  const log = shown.find((entry) => entry.id === selected) ?? shown[0];
  const remove = gt`Delete`;
  const tabs: Record<Filter, string> = {
    all: gt`All`,
    essential: gt`Essential logs`,
    secondary: gt`Secondary logs`,
  };
  const downloads: Record<Filter, string> = {
    all: gt`Download all logs`,
    essential: gt`Download essential`,
    secondary: gt`Download secondary`,
  };
  const deletions: Record<Filter, string> = {
    all: gt`Delete all logs`,
    essential: gt`Delete essential`,
    secondary: gt`Delete secondary`,
  };

  return (
    <div className="flex h-[min(36rem,70dvh)] gap-3 text-sm max-sm:flex-col">
      <div className="flex w-72 shrink-0 flex-col gap-2 max-sm:h-48 max-sm:w-full">
        {FILTERS.map((level) => (
          <div key={level} className="flex gap-1">
            <Button
              type="button"
              size="xs"
              variant="outline"
              className="min-w-0 flex-1 justify-start"
              data-tip={gt`Save as .log file`}
              disabled={of(level).length === 0}
              onClick={() =>
                downloadText(`t3-logs-${level}.log`, of(level).map(logText).join("\n\n---\n\n"))
              }
            >
              <DownloadIcon />
              <span className="truncate">{downloads[level]}</span>
            </Button>
            <Button
              type="button"
              size="xs"
              variant="destructive-outline"
              disabled={of(level).length === 0}
              data-tip={deletions[level]}
              aria-label={deletions[level]}
              onBlur={() => setConfirming(null)}
              onClick={() => {
                if (confirming !== level) return setConfirming(level);
                clearLogs(level === "all" ? undefined : level);
                setConfirming(null);
              }}
            >
              <Trash2Icon />
              {confirming === level ? gt`Confirm` : null}
            </Button>
          </div>
        ))}
        <div role="group" aria-label={gt`Level`} className="flex gap-1">
          {FILTERS.map((level) => (
            <Button
              key={level}
              type="button"
              size="xs"
              variant={filter === level ? "secondary" : "ghost"}
              data-tip={tabs[level]}
              aria-pressed={filter === level}
              onClick={() => setFilter(level)}
            >
              {level === "all" ? tabs.all : level === "essential" ? gt`Essential` : gt`Secondary`}
            </Button>
          ))}
        </div>
        <Input
          size="sm"
          type="search"
          aria-label={gt`Search the logs`}
          placeholder={gt`Search the logs`}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <ul className="min-h-0 flex-1 overflow-y-auto">
          {shown.map((entry) => (
            <li key={entry.id} className="flex items-center gap-1">
              <Button
                type="button"
                size="sm"
                variant={entry.id === log?.id ? "secondary" : "ghost"}
                className="min-w-0 flex-1 justify-start"
                aria-current={entry.id === log?.id}
                data-tip={`${logName(entry)}: ${entry.summary}`}
                onClick={() => setSelected(entry.id)}
              >
                <span className="truncate tabular-nums">{logName(entry)}</span>
                <LevelBadge level={logLevel(entry)} />
              </Button>
              <Button
                type="button"
                size="icon-xs"
                variant="ghost"
                data-tip={remove}
                aria-label={remove}
                onClick={() => removeLog(entry.id)}
              >
                <Trash2Icon />
              </Button>
            </li>
          ))}
        </ul>
      </div>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
        {log ? (
          <>
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                type="button"
                size="sm"
                data-tip={gt`Copy this log`}
                onClick={() => copyToClipboard(logText(log), undefined)}
              >
                {isCopied ? gt`Copied ✓` : gt`Copy log`}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                data-tip={gt`Save this log`}
                onClick={() => downloadText(logFileName(log), logText(log))}
              >
                <DownloadIcon />
                {gt`Download log`}
              </Button>
              <Button
                type="button"
                size="icon-sm"
                variant="destructive-outline"
                data-tip={remove}
                aria-label={gt`Delete this log`}
                onClick={() => removeLog(log.id)}
              >
                <Trash2Icon />
              </Button>
            </div>
            <div dir="ltr" className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto">
              <section className="rounded-lg border bg-card p-3">
                <h3 className="font-medium">{gt`Explanation`}</h3>
                <p className="whitespace-pre-wrap break-words">{log.summary}</p>
                <p className="mt-2 whitespace-pre-wrap break-words text-muted-foreground">
                  {log.fix}
                </p>
              </section>
              <section>
                <h3 className="font-medium">{gt`Technical details`}</h3>
                <pre className="overflow-x-auto whitespace-pre-wrap break-words rounded-lg border bg-muted p-3 font-mono text-xs">
                  {log.details}
                </pre>
              </section>
            </div>
          </>
        ) : (
          <p className="text-muted-foreground">{gt`Nothing has been logged.`}</p>
        )}
      </div>
    </div>
  );
}

function LogActions({ onLeave }: { readonly onLeave: () => void }) {
  const gt = useGT();
  const { logs } = useLogStore();
  return (
    <div className="mb-3 flex flex-wrap items-center gap-2">
      <Button
        type="button"
        size="xs"
        data-tip={gt`Report these errors`}
        disabled={essentialLogs(logs).length === 0}
        onClick={() => {
          onLeave();
          openBugReport();
        }}
      >
        {gt`Send the essential errors`}
      </Button>
      <FeedbackButtons onOpen={onLeave} />
      <Button
        type="button"
        size="xs"
        variant="outline"
        data-tip={gt`Official GitHub`}
        onClick={() => openExternalLink(STUDIO_GITHUB_URL)}
      >
        <ExternalLinkIcon />
        {gt`Official GitHub`}
      </Button>
    </div>
  );
}

/** Mounted while the log center is open, so only opening it clears the badge. */
function MarkRead() {
  const { next } = useLogStore();
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- stores in localStorage that the listed logs were read
  useEffect(markLogsSeen, [next]);
  return null;
}

/** The whole log store, for a window other than the log center. */
export function LogPanel({ onLeave }: { readonly onLeave: () => void }) {
  return (
    <div>
      <LogActions onLeave={onLeave} />
      <LogList />
    </div>
  );
}

function LogCenterModule() {
  const gt = useGT();
  const open = useLogCenterOpen((state) => state.open);
  const request = useLogCenterOpen((state) => state.request);
  return (
    <Dialog open={open} onOpenChange={(next) => !next && closeLogCenter()}>
      <DialogPopup className="max-w-5xl">
        <DialogHeader>
          <DialogTitle>{gt`Log center`}</DialogTitle>
        </DialogHeader>
        <DialogPanel>
          {open ? (
            <>
              <MarkRead />
              <LogActions onLeave={closeLogCenter} />
              <LogList key={request} />
            </>
          ) : null}
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}

export const LogCenter = studioModule("LogCenter", LogCenterModule, { floating: true });
