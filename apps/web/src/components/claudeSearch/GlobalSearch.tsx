import { studioModule } from "../claudeNotice/StudioErrorBoundary";
import { useAtomValue } from "@effect/atom-react";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { MessageSearchMatch } from "@t3tools/contracts/messageSearch";
import { MESSAGE_SEARCH_CONTAINS, MESSAGE_SEARCH_FLAGS } from "@t3tools/contracts/messageSearch";
import { useNavigate } from "@tanstack/react-router";
import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import { useGT, useMessages } from "gt-react";
import { SearchIcon, XIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { openCommandPalette } from "../../commandPaletteBus";
import { useRightPanelStore } from "../../rightPanelStore";
import { deriveProviderInstanceEntries } from "../../providerInstances";
import { useProjects, useQuietThreadShells } from "../../state/entities";
import { usePrimaryEnvironmentId } from "../../state/environments";
import { useDebouncedValue } from "../../state/queries";
import { useEnvironmentQuery } from "../../state/query";
import { primaryServerProvidersAtom, serverEnvironment } from "../../state/server";
import { buildThreadRouteParams } from "../../threadRoutes";
import { useSkillLibrary } from "../claudeSkills/useSkillLibrary";
import { bridgeSlug, formatTimestamp } from "../claudeSoftware/format";
import { Button } from "../ui/button";
import {
  addFilter,
  completionFor,
  CONTAINS_NAMES,
  type Filter,
  FLAG_NAMES,
  OPERATORS,
  toSearchInput,
  VALUE_FLAGS,
} from "./query";
import { revealMessage } from "./reveal";

interface Suggestion {
  readonly label: string;
  readonly detail?: string;
  /** Text to put in the field, to go on completing. */
  readonly type?: string;
  readonly filter?: Filter;
}

const localDay = (daysAgo: number) => {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  const two = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
};

function Highlighted({ text, query }: { readonly text: string; readonly query: string }) {
  const at = query === "" ? -1 : text.toLowerCase().indexOf(query.toLowerCase());
  if (at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <mark className="rounded-xs bg-primary/30 text-foreground">
        {text.slice(at, at + query.length)}
      </mark>
      {text.slice(at + query.length)}
    </>
  );
}

function GlobalSearchModule(props: {
  /** The thread on screen, which a search opens scoped to. */
  readonly thread: { readonly id: string; readonly title: string } | null;
}) {
  const gt = useGT();
  const navigate = useNavigate();
  const environmentId = usePrimaryEnvironmentId();
  const projects = useProjects();
  const threads = useQuietThreadShells();
  const providers = deriveProviderInstanceEntries(useAtomValue(primaryServerProvidersAtom));
  const { skills } = useSkillLibrary(environmentId);
  const software = useEnvironmentQuery(
    environmentId === null ? null : serverEnvironment.software({ environmentId, input: {} }),
    useMessages(),
  ).data?.items;
  const [open, setOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [filters, setFilters] = useState<ReadonlyArray<Filter>>([]);
  const [text, setText] = useState("");
  const [highlighted, setHighlighted] = useState(0);
  const [detailsShown, setDetailsShown] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Read once: the offset only matters for hour filters.
  const [utcOffset] = useState(() => -new Date().getTimezoneOffset());
  const debounced = useDebouncedValue(JSON.stringify(toSearchInput(filters, text, utcOffset)), 250);
  const input = JSON.parse(debounced) as ReturnType<typeof toSearchInput>;
  const results = useEnvironmentQuery(
    open && input && environmentId !== null
      ? serverEnvironment.messageSearch({ environmentId, input })
      : null,
    useMessages(),
  );

  const threadId = props.thread?.id;
  const threadRef =
    environmentId !== null && threadId !== undefined
      ? scopeThreadRef(environmentId, threadId as ThreadId)
      : null;

  const showDetails = () => {
    if (!threadRef) return;
    setDetailsShown(true);
    // The card moves this to its inline place when there is room beside the chat.
    useRightPanelStore.getState().setThreadPanelOpen(threadRef, "popover", true);
  };

  // The window's own details button brings the card forward, even when the results were covering
  // an open card that the press would otherwise close.
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- follows the right panel store, which the header button writes
  useEffect(() => {
    if (!open || detailsShown) return;
    const unsubscribe = useRightPanelStore.subscribe((state, previous) => {
      if (state.threadPanelVisibilityByThreadKey === previous.threadPanelVisibilityByThreadKey) {
        return;
      }
      unsubscribe();
      // After the press has finished writing.
      queueMicrotask(showDetails);
    });
    return unsubscribe;
  });

  const show = (scoped: boolean) => {
    setDetailsShown(false);
    setOpen(true);
    setMenuOpen(true);
    setFilters(
      scoped && props.thread
        ? [{ op: "dans", value: `thread:${props.thread.id}`, label: props.thread.title }]
        : [],
    );
    setText("");
    requestAnimationFrame(() => inputRef.current?.focus());
  };
  const close = () => {
    setOpen(false);
    setMenuOpen(false);
    setText("");
  };

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- window shortcuts, taken before the app's own bindings
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || !event.altKey || event.shiftKey) return;
      // The physical key: with Alt held, some layouts report another character.
      if (event.code !== "KeyF" && event.code !== "KeyK") return;
      event.preventDefault();
      event.stopPropagation();
      show(event.code === "KeyF");
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  });

  const { completion, rest } = completionFor(text);
  const partial = completion.partial.toLowerCase();
  const operatorHelp: Record<(typeof OPERATORS)[number], string> = {
    de: gt`Author or model`,
    dans: gt`Project or thread`,
    contient: gt`Kind of content`,
    avant: gt`Before a day`,
    après: gt`After a day`,
    date: gt`On a day`,
    heure: gt`Time of day`,
  };
  const flagHelp: Record<(typeof MESSAGE_SEARCH_FLAGS)[number], string> = {
    pinned: gt`Pinned threads`,
    code: gt`Code blocks or changed files`,
    error: gt`Errors`,
    costly: gt`High token use`,
    long: gt`Detailed answers`,
  };

  const suggestions = ((): ReadonlyArray<Suggestion> => {
    const value = (op: Filter["op"], id: string, label: string, detail?: string): Suggestion => ({
      label,
      ...(detail === undefined ? {} : { detail }),
      filter: { op, value: id, label },
    });
    if (completion.kind === "operators") {
      return [
        ...OPERATORS.map((op) => ({ label: `${op}:`, detail: operatorHelp[op], type: `${op}:` })),
        { label: "%", detail: gt`Advanced filters`, type: "%" },
      ].filter((entry) => entry.label.startsWith(partial));
    }
    if (completion.kind === "flags") {
      return [
        ...MESSAGE_SEARCH_FLAGS.map((flag) =>
          value("flag", flag, `%${FLAG_NAMES[flag]}`, flagHelp[flag]),
        ),
        ...VALUE_FLAGS.map((flag) => ({ label: `%${flag}:`, type: `%${flag}:` })),
      ].filter((entry) => entry.label.slice(1).startsWith(partial));
    }
    const models = providers.flatMap((entry) =>
      entry.enabled ? entry.models.map((model) => ({ entry, model })) : [],
    );
    const all = ((): ReadonlyArray<Suggestion> => {
      switch (completion.op) {
        case "de":
          return [
            value("de", "user", gt`user`),
            value("de", "ai", gt`ai`),
            ...providers
              .filter((entry) => entry.enabled)
              .map((entry) => value("de", entry.instanceId, entry.displayName)),
            ...models.map(({ entry, model }) =>
              value("de", model.slug, model.name, entry.displayName),
            ),
          ];
        case "dans": {
          const ordered = threads
            .filter((thread) => thread.environmentId === environmentId && !thread.archivedAt)
            .toSorted((a, b) => Number(Boolean(b.pinnedAt)) - Number(Boolean(a.pinnedAt)));
          return [
            ...projects
              .filter((project) => project.environmentId === environmentId && !project.archivedAt)
              .toSorted((a, b) => Number(Boolean(b.pinnedAt)) - Number(Boolean(a.pinnedAt)))
              .map((project) => value("dans", `project:${project.id}`, project.title, gt`Project`)),
            ...ordered.map((thread) =>
              value("dans", `thread:${thread.id}`, thread.title, gt`Thread`),
            ),
          ];
        }
        case "contient":
          return MESSAGE_SEARCH_CONTAINS.map((kind) =>
            value("contient", kind, CONTAINS_NAMES[kind]),
          );
        case "avant":
        case "après":
        case "date": {
          const days = [
            [gt`Today`, 0],
            [gt`Yesterday`, 1],
            [gt`7 days ago`, 7],
            [gt`30 days ago`, 30],
          ] as const;
          const typed = /^\d{4}-\d{2}-\d{2}$/.test(completion.partial)
            ? [value(completion.op, completion.partial, completion.partial)]
            : [];
          return [
            ...typed,
            ...days.map(([label, ago]) =>
              value(completion.op, localDay(ago), label, localDay(ago)),
            ),
          ];
        }
        case "heure":
          return [
            value("heure", "6-11", gt`Morning`, "06:00 - 11:59"),
            value("heure", "12-17", gt`Afternoon`, "12:00 - 17:59"),
            value("heure", "18-22", gt`Evening`, "18:00 - 22:59"),
            value("heure", "23-23", gt`Late night`, "23:00 - 23:59"),
            value("heure", "0-5", gt`Night`, "00:00 - 05:59"),
          ];
        case "connecteur":
          return providers
            .filter((entry) => entry.enabled)
            .map((entry) => value("connecteur", entry.instanceId, entry.displayName));
        case "skill":
          return skills.map((skill) => value("skill", skill.name, skill.name));
        case "logiciel":
          return (software ?? []).map((item) =>
            value("logiciel", bridgeSlug(item.name), item.name),
          );
        default:
          return [];
      }
    })();
    const isDay = ["avant", "après", "date"].includes(completion.op);
    return isDay
      ? all
      : all.filter((entry) => entry.label.toLowerCase().includes(partial)).slice(0, 40);
  })();
  const active = Math.min(highlighted, Math.max(0, suggestions.length - 1));

  const pick = (suggestion: Suggestion) => {
    if (suggestion.filter) {
      setFilters((current) => addFilter(current, suggestion.filter!));
      setText(rest);
    } else setText(rest + suggestion.type);
    setHighlighted(0);
    inputRef.current?.focus();
  };

  const jump = (match: MessageSearchMatch) => {
    if (environmentId === null) return;
    const ref = scopeThreadRef(environmentId, match.threadId);
    if (match.messageId) revealMessage(scopedThreadKey(ref), match.messageId);
    setMenuOpen(false);
    void navigate({ to: "/$environmentId/$threadId", params: buildThreadRouteParams(ref) });
  };

  if (!open) {
    return (
      <Button
        type="button"
        size="icon-sm"
        variant="ghost"
        data-tip={gt`Search`}
        aria-label={gt`Search messages`}
        data-feature="search"
        onClick={() => show(true)}
      >
        <SearchIcon />
      </Button>
    );
  }

  const dayOp = completion.kind === "values" && ["avant", "après", "date"].includes(completion.op);
  return (
    <div className="w-96 shrink-0 max-lg:w-64 max-sm:w-40" data-global-search="">
      <div className="flex flex-wrap items-center gap-1 rounded-md border bg-card px-1.5 py-0.5">
        {filters.map((filter) => (
          <button
            key={`${filter.op}:${filter.value}`}
            type="button"
            className="max-w-32 truncate rounded bg-primary/25 px-1 text-xs"
            data-tip={gt`Remove filter`}
            aria-label={gt`Remove the filter ${{ name: filter.label }}`}
            onClick={() => setFilters(filters.filter((other) => other !== filter))}
          >
            {filter.op === "flag" ? "" : `${filter.op}: `}
            {filter.label} ×
          </button>
        ))}
        <input
          ref={inputRef}
          className="min-w-16 flex-1 bg-transparent py-0.5 text-sm outline-none"
          aria-label={gt`Search messages`}
          placeholder={gt`Search…`}
          value={text}
          onFocus={() => setMenuOpen(true)}
          onChange={(event) => {
            setDetailsShown(false);
            setText(event.target.value);
            setMenuOpen(true);
            setHighlighted(0);
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.stopPropagation();
              if (menuOpen) setMenuOpen(false);
              else close();
              return;
            }
            if (event.key === "Backspace" && text === "") setFilters(filters.slice(0, -1));
            if (!menuOpen || suggestions.length === 0) return;
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              const step = event.key === "ArrowDown" ? 1 : -1;
              setHighlighted((active + step + suggestions.length) % suggestions.length);
            } else if (event.key === "Tab" || (event.key === "Enter" && text !== rest)) {
              // With no word being typed, Enter just searches.
              event.preventDefault();
              pick(suggestions[active]!);
            } else if (event.key === "Enter") setMenuOpen(false);
          }}
        />
        {input && detailsShown ? (
          <Button
            type="button"
            size="xs"
            variant="secondary"
            onClick={() => setDetailsShown(false)}
          >
            {gt`Results: ${{ count: results.data?.matches.length ?? 0 }}`}
          </Button>
        ) : null}
        <Button
          type="button"
          size="icon-xs"
          variant="ghost"
          data-tip={gt`Close`}
          aria-label={gt`Close`}
          onClick={close}
        >
          <XIcon />
        </Button>
      </div>
      {menuOpen
        ? createPortal(
            // The header clips, so the menu renders outside it.
            <div className="fixed end-2 top-14 z-50 flex max-h-80 w-96 max-w-[calc(100vw-1rem)] flex-col overflow-y-auto rounded-lg border bg-popover p-1 shadow-lg">
              {dayOp ? (
                <input
                  type="date"
                  aria-label={gt`Pick a day`}
                  className="mb-1 rounded border bg-transparent px-2 py-1 text-sm"
                  onChange={(event) => {
                    const day = event.target.value;
                    if (day && completion.kind === "values") {
                      pick({ label: day, filter: { op: completion.op, value: day, label: day } });
                    }
                  }}
                />
              ) : null}
              <ul role="listbox" aria-label={gt`Suggestions`}>
                {suggestions.map((suggestion, index) => (
                  <li
                    key={`${suggestion.label}:${suggestion.detail ?? ""}:${suggestion.filter?.value ?? ""}`}
                    role="option"
                    aria-selected={index === active}
                  >
                    <button
                      type="button"
                      tabIndex={-1}
                      // Keeps focus in the field while picking with the mouse.
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => pick(suggestion)}
                      className={`flex w-full items-center gap-2 rounded px-2 py-1 text-start text-sm ${index === active ? "bg-accent" : ""}`}
                    >
                      <span className="shrink-0 rounded bg-primary/20 px-1 text-xs">
                        {suggestion.label}
                      </span>
                      <span className="ms-auto truncate text-muted-foreground text-xs">
                        {suggestion.detail}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>,
            document.body,
          )
        : null}
      {input && !detailsShown
        ? createPortal(
            <aside
              aria-label={gt`Search results`}
              data-search-results=""
              className="fixed end-0 top-14 bottom-0 z-40 flex w-80 max-w-full flex-col gap-1 overflow-y-auto border-s bg-popover p-2 shadow-xl"
            >
              {threadRef ? (
                <div role="group" aria-label={gt`Right panel`} className="flex gap-1">
                  <Button type="button" size="xs" variant="ghost" onClick={showDetails}>
                    {gt`Thread details`}
                  </Button>
                  <Button type="button" size="xs" variant="secondary" aria-pressed>
                    {gt`Search results`}
                  </Button>
                </div>
              ) : null}
              <div className="flex items-center justify-between gap-2">
                <p className="text-muted-foreground text-xs">
                  {results.isPending
                    ? gt`Searching…`
                    : gt`Results: ${{ count: results.data?.matches.length ?? 0 }}`}
                </p>
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  onClick={() => openCommandPalette()}
                >
                  {gt`Commands`}
                </Button>
              </div>
              {results.error ? (
                <p className="text-destructive-foreground text-xs">{results.error}</p>
              ) : null}
              {results.data?.matches.map((match) => (
                <button
                  key={`${match.threadId}:${match.kind}:${match.at}`}
                  type="button"
                  onClick={() => jump(match)}
                  className="flex flex-col gap-0.5 rounded-md border bg-card p-2 text-start hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  <span className="truncate text-muted-foreground text-xs">
                    {match.projectTitle} · {match.threadTitle}
                  </span>
                  <span className="flex justify-between gap-2 text-xs">
                    <span className="truncate font-medium text-primary">
                      {match.kind === "user" ? gt`You` : (match.model ?? gt`AI`)}
                    </span>
                    <span className="shrink-0 text-muted-foreground tabular-nums">
                      {formatTimestamp(match.at)}
                    </span>
                  </span>
                  <span className="line-clamp-3 text-sm">
                    <Highlighted text={match.snippet} query={input.text} />
                  </span>
                </button>
              ))}
            </aside>,
            document.body,
          )
        : null}
    </div>
  );
}

export const GlobalSearch = studioModule("GlobalSearch", GlobalSearchModule);
