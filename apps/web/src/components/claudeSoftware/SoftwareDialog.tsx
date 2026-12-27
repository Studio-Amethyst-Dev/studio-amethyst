import { studioModule } from "../claudeNotice/StudioErrorBoundary";
import type {
  SoftwareCheckDetails,
  SoftwareConnection,
  SoftwareLogEntry,
} from "@t3tools/contracts/software";
import { useGT, useMessages } from "gt-react";
import {
  AppWindowIcon,
  AudioLinesIcon,
  BoxIcon,
  CheckIcon,
  CircleHelpIcon,
  DownloadIcon,
  FileTextIcon,
  FilmIcon,
  ImageIcon,
  PlusIcon,
  Trash2Icon,
  VideoIcon,
} from "lucide-react";
import { useRef, useState } from "react";

import { readLocalApi } from "../../localApi";
import { useEnvironmentQuery } from "../../state/query";
import { usePrimaryEnvironmentId } from "../../state/environments";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { resolveLocalFilePath } from "../chat/folderDrop";
import { Button } from "../ui/button";
import { Dialog, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "../ui/dialog";
import { Input } from "../ui/input";
import { toastManager } from "../ui/toast";
import { formatLogs, formatTimestamp, nameFromPath } from "./format";

const ICONS = [
  [/blender/i, BoxIcon],
  [/gimp/i, ImageIcon],
  [/audacity/i, AudioLinesIcon],
  [/office/i, FileTextIcon],
  [/obs/i, VideoIcon],
  [/ffmpeg/i, FilmIcon],
] as const;

function SoftwareIcon({ name }: { readonly name: string }) {
  const Icon = ICONS.find(([pattern]) => pattern.test(name))?.[1] ?? AppWindowIcon;
  return <Icon aria-hidden className="size-4 shrink-0 text-primary" />;
}

function StatusMark({ status }: { readonly status: SoftwareConnection["status"] }) {
  const gt = useGT();
  return status === "ready" ? (
    <CheckIcon
      aria-label={gt({ context: "status of a software, it works" })`Working`}
      className="size-4 shrink-0 text-success-foreground"
    />
  ) : (
    <CircleHelpIcon
      aria-label={gt`Needs attention`}
      className="size-4 shrink-0 text-warning-foreground"
    />
  );
}

function Details({ details }: { readonly details: SoftwareCheckDetails }) {
  const gt = useGT();
  const rows = [
    [gt`Checked path`, details.checkedPath],
    [gt`Command`, details.command ?? ""],
    [gt`Exit code`, details.exitCode === null ? "" : String(details.exitCode)],
    ["stdout", details.stdout],
    ["stderr", details.stderr],
  ] as const;
  return (
    <details className="text-xs">
      <summary className="cursor-pointer text-muted-foreground">{gt`Technical details`}</summary>
      <dl className="mt-1 flex flex-col gap-1">
        {rows.map(([label, value]) =>
          value === "" ? null : (
            <div key={label}>
              <dt className="text-muted-foreground">{label}</dt>
              <dd>
                <pre
                  dir="ltr"
                  className="max-h-40 overflow-auto whitespace-pre-wrap break-all rounded bg-muted p-2 font-mono select-text"
                >
                  {value}
                </pre>
              </dd>
            </div>
          ),
        )}
      </dl>
    </details>
  );
}

/** A path with the operating system's own pickers. Only the desktop app learns a picked path. */
function PathField(props: { readonly value: string; readonly onChange: (value: string) => void }) {
  const gt = useGT();
  const fileInput = useRef<HTMLInputElement>(null);
  const noPath = () =>
    toastManager.add({
      type: "warning",
      title: gt`Browsing needs the desktop app. Type the path instead.`,
    });
  return (
    <div className="flex flex-col gap-1.5">
      <Input
        dir="ltr"
        aria-label={gt`Software path`}
        placeholder={gt`Software path`}
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
      />
      <div className="flex gap-1.5">
        <Button
          type="button"
          size="xs"
          variant="outline"
          onClick={() => fileInput.current?.click()}
        >
          {gt`Browse for a file`}
        </Button>
        <Button
          type="button"
          size="xs"
          variant="outline"
          onClick={() => {
            const pickFolder = window.desktopBridge?.pickFolder;
            if (!pickFolder) return noPath();
            void pickFolder().then((folder) => folder !== null && props.onChange(folder));
          }}
        >
          {gt`Browse for a folder`}
        </Button>
      </div>
      <input
        ref={fileInput}
        type="file"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          const picked = resolveLocalFilePath(file, window.desktopBridge?.getPathForFile);
          if (picked === null) noPath();
          else props.onChange(picked);
        }}
      />
    </div>
  );
}

interface Outcome {
  readonly name: string;
  readonly connected: boolean;
  readonly explanation: string;
}

function ResultMessage({ outcome }: { readonly outcome: Outcome }) {
  const gt = useGT();
  return (
    <div role="status" className="flex flex-col gap-1">
      <p
        className={
          outcome.connected
            ? "font-medium text-success-foreground text-sm"
            : "font-medium text-destructive-foreground text-sm"
        }
      >
        {outcome.connected
          ? gt`${{ name: outcome.name }} was added successfully`
          : gt`${{ name: outcome.name }} could not be added`}
      </p>
      <p className="text-muted-foreground text-xs">{outcome.explanation}</p>
    </div>
  );
}

function AddForm(props: {
  readonly busy: boolean;
  readonly outcome: Outcome | null;
  readonly onConnect: (name: string, path: string) => void;
}) {
  const gt = useGT();
  const [path, setPath] = useState("");
  const [typedName, setTypedName] = useState<string | null>(null);
  const name = typedName ?? nameFromPath(path);
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (name.trim() && path.trim()) props.onConnect(name.trim(), path.trim());
      }}
    >
      <p className="text-muted-foreground text-sm">
        {gt`Connect software installed on this computer through CLI-Anything, such as Blender, GIMP, Audacity, LibreOffice, OBS or FFmpeg.`}
      </p>
      <PathField value={path} onChange={setPath} />
      <Input
        aria-label={gt`Software name`}
        placeholder={gt`Software name`}
        value={name}
        onChange={(event) => setTypedName(event.target.value)}
      />
      <p className="text-muted-foreground text-xs">
        {gt`Connecting may download and install the CLI-Anything bridge with pip.`}
      </p>
      <Button
        type="submit"
        size="sm"
        className="self-start"
        disabled={props.busy || !name.trim() || !path.trim()}
      >
        {props.busy ? gt`Connecting…` : gt`Connect`}
      </Button>
      {props.outcome ? <ResultMessage outcome={props.outcome} /> : null}
    </form>
  );
}

function SoftwareDetail(props: {
  readonly item: SoftwareConnection;
  readonly busy: boolean;
  readonly onSavePath: (path: string) => void;
  readonly onTest: () => void;
  readonly onRemove: () => void;
  readonly logs: ReadonlyArray<SoftwareLogEntry>;
  readonly onRemoveLog: (entry: SoftwareLogEntry) => void;
}) {
  const gt = useGT();
  const { item } = props;
  const [path, setPath] = useState(item.path);
  const changed = path.trim() !== item.path;
  return (
    <div className="flex flex-col gap-3">
      <h3 className="flex items-center gap-2 font-medium">
        <SoftwareIcon name={item.name} />
        {item.name}
        <StatusMark status={item.status} />
        <span className="text-muted-foreground text-xs">
          {item.status === "ready"
            ? gt({ context: "status of a software, it works" })`Working`
            : gt`Needs attention`}
        </span>
      </h3>
      <PathField value={path} onChange={setPath} />
      <Button
        type="button"
        size="sm"
        className="self-start"
        disabled={props.busy || !path.trim()}
        onClick={() => (changed ? props.onSavePath(path.trim()) : props.onTest())}
      >
        {props.busy ? gt`Testing…` : changed ? gt`Save path and connect` : gt`Test connection`}
      </Button>
      <section
        className={
          item.status === "ready"
            ? "flex flex-col gap-2 rounded-lg border border-primary/35 bg-card p-3"
            : "flex flex-col gap-2 rounded-lg border border-warning/50 bg-card p-3"
        }
      >
        <p className="text-sm">{item.explanation}</p>
        <p className="text-muted-foreground text-xs tabular-nums">
          {formatTimestamp(item.checkedAt)}
        </p>
        <Details details={item.details} />
      </section>
      <Button
        type="button"
        size="sm"
        variant="destructive"
        className="mt-4 self-start"
        disabled={props.busy}
        onClick={props.onRemove}
      >
        {gt`Delete`}
      </Button>
      <h4 className="font-medium text-sm">{gt`Logs`}</h4>
      <Logs entries={props.logs} onRemove={props.onRemoveLog} />
    </div>
  );
}

const fileSafe = (text: string) => text.replace(/[^a-z0-9]+/gi, "-");

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

function Logs({
  entries,
  onRemove,
}: {
  readonly entries: ReadonlyArray<SoftwareLogEntry>;
  readonly onRemove: (entry: SoftwareLogEntry) => void;
}) {
  const gt = useGT();
  if (entries.length === 0) {
    return <p className="text-muted-foreground text-sm">{gt`No operations yet.`}</p>;
  }
  const actions = { connect: gt`Connect`, test: gt`Test connection`, remove: gt`Delete` };
  return (
    <ul className="flex flex-col gap-2">
      {entries.map((entry) => (
        <li
          key={`${entry.at}:${entry.software}:${entry.action}`}
          className="flex flex-col gap-1 rounded-lg border bg-card p-2.5"
        >
          <p className="flex flex-wrap items-center gap-x-2 text-xs">
            <span className="text-muted-foreground tabular-nums">{formatTimestamp(entry.at)}</span>
            <span className="font-medium">{entry.software}</span>
            <span className="text-muted-foreground">{actions[entry.action]}</span>
            <span
              className={
                entry.level === "success"
                  ? "text-success-foreground"
                  : entry.level === "warning"
                    ? "text-warning-foreground"
                    : "text-destructive-foreground"
              }
            >
              {entry.level === "success"
                ? gt`Success`
                : entry.level === "warning"
                  ? gt`Warning`
                  : gt`Failed`}
            </span>
            <span className="ms-auto flex gap-0.5">
              <Button
                type="button"
                size="icon-xs"
                variant="ghost"
                data-tip={gt`Download`}
                aria-label={gt`Download this log`}
                onClick={() =>
                  download(
                    `t3-studio-software-log-${fileSafe(entry.software)}-${fileSafe(entry.at)}.log`,
                    formatLogs([entry]),
                  )
                }
              >
                <DownloadIcon />
              </Button>
              <Button
                type="button"
                size="icon-xs"
                variant="ghost"
                data-tip={gt`Delete`}
                aria-label={gt`Delete this log`}
                onClick={() => onRemove(entry)}
              >
                <Trash2Icon />
              </Button>
            </span>
          </p>
          <p className="text-sm">{entry.message}</p>
          {entry.details && entry.level !== "success" ? <Details details={entry.details} /> : null}
        </li>
      ))}
    </ul>
  );
}

type View =
  | { readonly kind: "add" }
  | { readonly kind: "logs" }
  | { readonly kind: "item"; readonly id: string };

function SoftwareWindow() {
  const gt = useGT();
  const environmentId = usePrimaryEnvironmentId();
  const query = useEnvironmentQuery(
    environmentId === null ? null : serverEnvironment.software({ environmentId, input: {} }),
    useMessages(),
  );
  const connectSoftware = useAtomCommand(serverEnvironment.connectSoftware, {
    reportFailure: false,
  });
  const testSoftware = useAtomCommand(serverEnvironment.testSoftware, { reportFailure: false });
  const removeSoftware = useAtomCommand(serverEnvironment.removeSoftware, {
    reportFailure: false,
  });
  const removeSoftwareLogs = useAtomCommand(serverEnvironment.removeSoftwareLogs, {
    reportFailure: false,
  });
  const [view, setView] = useState<View>({ kind: "add" });
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const items = query.data?.items ?? [];
  const selected = view.kind === "item" ? items.find((item) => item.id === view.id) : undefined;

  const failed = () =>
    toastManager.add({ type: "error", title: gt`The request could not be completed.` });

  const run = async (request: () => Promise<{ readonly _tag: string }>) => {
    setBusy(true);
    const result = await request();
    setBusy(false);
    if (result._tag === "Failure") failed();
    query.refresh();
  };

  const connect = (name: string, path: string, id?: string) => {
    if (environmentId === null) return;
    setOutcome(null);
    void run(async () => {
      const result = await connectSoftware({
        environmentId,
        input: { name, path, ...(id === undefined ? {} : { id }) },
      });
      if (result._tag === "Success" && id === undefined) {
        setOutcome({
          name,
          connected: result.value.connected,
          explanation: result.value.explanation,
        });
      }
      return result;
    });
  };

  const remove = async (item: SoftwareConnection) => {
    if (environmentId === null) return;
    const confirmed = await readLocalApi()?.dialogs.confirm(
      gt`Remove ${{ name: item.name }} and its connection?`,
    );
    if (!confirmed) return;
    await run(() => removeSoftware({ environmentId, input: { id: item.id } }));
    setView({ kind: "add" });
  };

  const logs = query.data?.logs ?? [];
  const removeLog = (entry: SoftwareLogEntry) => {
    if (environmentId === null) return;
    const { at, software, action } = entry;
    void run(() =>
      removeSoftwareLogs({ environmentId, input: { entry: { at, software, action } } }),
    );
  };
  const removeAllLogs = async () => {
    if (environmentId === null) return;
    const confirmed = await readLocalApi()?.dialogs.confirm(gt`Delete the whole log history?`);
    if (confirmed) await run(() => removeSoftwareLogs({ environmentId, input: {} }));
  };

  return (
    <div className="flex h-[min(32rem,70dvh)] gap-3">
      <nav aria-label={gt`Connected software`} className="flex w-44 shrink-0 flex-col gap-1">
        <Button
          type="button"
          size="sm"
          variant={view.kind === "add" ? "secondary" : "ghost"}
          onClick={() => {
            setOutcome(null);
            setView({ kind: "add" });
          }}
        >
          <PlusIcon />
          {gt`Add software`}
        </Button>
        <ul className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto">
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                aria-current={selected?.id === item.id ? "true" : undefined}
                onClick={() => setView({ kind: "item", id: item.id })}
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring aria-[current=true]:bg-accent"
              >
                <SoftwareIcon name={item.name} />
                <span className="min-w-0 flex-1 truncate">{item.name}</span>
                <StatusMark status={item.status} />
              </button>
            </li>
          ))}
        </ul>
        <Button
          type="button"
          size="sm"
          variant={view.kind === "logs" ? "secondary" : "ghost"}
          onClick={() => setView({ kind: "logs" })}
        >
          {gt`Logs`}
        </Button>
      </nav>
      <div className="min-w-0 flex-1 overflow-y-auto border-s ps-3">
        {query.error ? (
          <p className="text-destructive-foreground text-sm">{query.error}</p>
        ) : view.kind === "logs" ? (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={logs.length === 0}
                onClick={() =>
                  download(
                    `t3-studio-software-logs-${formatTimestamp(new Date().toISOString()).slice(0, 10)}.log`,
                    formatLogs(logs),
                  )
                }
              >
                <DownloadIcon />
                {gt`Download all`}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="destructive"
                disabled={logs.length === 0 || busy}
                onClick={() => void removeAllLogs()}
              >
                <Trash2Icon />
                {gt`Delete all`}
              </Button>
            </div>
            <Logs entries={logs} onRemove={removeLog} />
          </div>
        ) : selected ? (
          <SoftwareDetail
            // A check can change the stored path, so the field starts over with it.
            key={`${selected.id}:${selected.path}`}
            item={selected}
            busy={busy}
            onSavePath={(path) => connect(selected.name, path, selected.id)}
            onTest={() => {
              if (environmentId === null) return;
              void run(() => testSoftware({ environmentId, input: { id: selected.id } }));
            }}
            onRemove={() => void remove(selected)}
            logs={logs.filter((entry) => entry.software === selected.name)}
            onRemoveLog={removeLog}
          />
        ) : (
          <AddForm busy={busy} outcome={outcome} onConnect={connect} />
        )}
      </div>
    </div>
  );
}

/** The sidebar entry and its window. */
function SoftwareEntryModule() {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        data-studio-entry=""
        data-tip={gt`Connected software`}
        data-feature="software"
        onClick={() => setOpen(true)}
      >
        <AppWindowIcon />
        <span>{gt`Connected software`}</span>
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogPopup className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>{gt`Connected software`}</DialogTitle>
          </DialogHeader>
          <DialogPanel>{open ? <SoftwareWindow /> : null}</DialogPanel>
        </DialogPopup>
      </Dialog>
    </>
  );
}

export const SoftwareEntry = studioModule("SoftwareEntry", SoftwareEntryModule);
