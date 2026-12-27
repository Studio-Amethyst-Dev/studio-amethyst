import { useGT } from "gt-react";
import { type ComponentType, type ErrorInfo, useState } from "react";

import { useCopyToClipboard } from "../../hooks/useCopyToClipboard";
import { addLog } from "../../studioLogs";
import { RenderErrorBoundary } from "../RenderErrorBoundary";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";

interface ModuleFailure {
  /** English on purpose: the report is made to be pasted into a bug report. */
  readonly summary: string;
  readonly details: string;
}

function describeFailure(name: string, error: unknown, info: ErrorInfo): ModuleFailure {
  const failure = error instanceof Error ? error : new Error(String(error));
  // Production React only gives the number of this one.
  const looped = /Maximum update depth|Too many re-renders|React error #(185|301)\b/.test(
    failure.message,
  );
  return {
    // oxlint-disable-next-line t3code/no-untranslated-copy -- English report for bug reports
    summary: `The Studio module "${name}" stopped: ${failure.name}: ${failure.message}${
      looped ? "\nThe component kept re-rendering in a loop." : ""
    }`,
    details: [
      `Component: ${name}`,
      `Time: ${new Date().toISOString()}`,
      `Page: ${window.location.href.split(/[?#]/)[0]}`,
      "",
      "JavaScript stack:",
      failure.stack ?? "(none)",
      "",
      "React component stack:",
      info.componentStack?.trim() || "(none)",
    ].join("\n"),
  };
}

function FailureLogs(props: { readonly failure: ModuleFailure; readonly onClose: () => void }) {
  const gt = useGT();
  const { copyToClipboard, isCopied } = useCopyToClipboard();
  const { summary, details } = props.failure;
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : props.onClose())}>
      <DialogPopup className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{gt`Module error log`}</DialogTitle>
        </DialogHeader>
        <DialogPanel>
          <div className="flex flex-col gap-3 text-sm">
            <p className="whitespace-pre-wrap break-words">{summary}</p>
            <pre className="max-h-80 overflow-auto rounded-lg border bg-muted p-3 font-mono text-xs">
              {details}
            </pre>
          </div>
        </DialogPanel>
        <DialogFooter>
          <Button
            type="button"
            onClick={() => copyToClipboard(`${summary}\n\n${details}`, undefined)}
          >
            {isCopied ? gt`Copied ✓` : gt`Copy`}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

function ModuleFailed(props: {
  readonly floating: boolean;
  readonly failure: ModuleFailure | null;
  readonly onReset: () => void;
}) {
  const gt = useGT();
  const [logsOpen, setLogsOpen] = useState(false);
  return (
    <span
      role="alert"
      data-studio-module-error=""
      className={`pointer-events-auto inline-flex max-w-full flex-wrap items-center gap-2 rounded-lg border border-destructive/50 bg-card px-2 py-1 text-xs ${
        props.floating ? "fixed bottom-3 left-3 z-[2000] shadow-lg" : ""
      }`}
    >
      {gt`This Studio module stopped.`}
      <Button type="button" size="xs" variant="outline" onClick={props.onReset}>
        {gt`Reset this module`}
      </Button>
      {props.failure === null ? null : (
        <Button type="button" size="xs" variant="outline" onClick={() => setLogsOpen(true)}>
          {gt`Logs`}
        </Button>
      )}
      {logsOpen && props.failure !== null ? (
        <FailureLogs failure={props.failure} onClose={() => setLogsOpen(false)} />
      ) : null}
    </span>
  );
}

/**
 * Keeps a failing Studio module from taking the discussion or the window with it.
 * `name` is given by hand because production builds minify function names.
 * `floating` is for hosts that have no place of their own in the layout.
 */
export function studioModule<Props extends object>(
  name: string,
  Module: ComponentType<Props>,
  options?: { readonly floating: boolean },
) {
  return function StudioModule(props: Props) {
    const [attempt, setAttempt] = useState(0);
    const [failure, setFailure] = useState<ModuleFailure | null>(null);
    return (
      <RenderErrorBoundary
        resetKeys={[attempt]}
        onError={(error, info) => {
          const report = describeFailure(name, error, info);
          setFailure(report);
          addLog({
            summary: report.summary,
            fix: "Click “Reset this module”. If it happens again, download this log and report it.",
            details: `Source: Studio module\n${report.details}`,
          });
        }}
        fallback={
          <ModuleFailed
            floating={options?.floating ?? false}
            failure={failure}
            onReset={() => {
              setFailure(null);
              setAttempt((count) => count + 1);
            }}
          />
        }
      >
        <Module {...props} />
      </RenderErrorBoundary>
    );
  };
}
