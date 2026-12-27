import { studioModule } from "../claudeNotice/StudioErrorBoundary";
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import { useGT, useMessages } from "gt-react";
import { useEffect, useState } from "react";

import { readProject } from "../../state/entities";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { useStudioSettings, writeStudioSettings } from "../claudeSettings/studioSettings";
import { type SaverScope, useSaverStore, writeSaver } from "../claudeSaver/saver";
import { Button } from "../ui/button";
import { Dialog, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "../ui/dialog";
import { Spinner } from "../ui/spinner";
import { useCloudSyncStore } from "./cloudSyncStore";
import { hidesCloudSyncNotice, memoryState } from "./status";

const ACCOUNT_PAGE = "https://cmem.ai/cloud-sync/start";

function useMemoryQuery(environmentId: EnvironmentId) {
  return useEnvironmentQuery(
    serverEnvironment.studioMemoryStatus({ environmentId, input: {} }),
    useMessages(),
  );
}

export function useMemoryState(environmentId: EnvironmentId) {
  const status = useMemoryQuery(environmentId).data;
  return memoryState(status?.cloudSync ?? false, useStudioSettings().compactionEngine);
}

/** Says whether a timeline notice is to be left out. */
export function useCloudSyncNoticeFilter(environmentId: EnvironmentId) {
  const cloud = useMemoryQuery(environmentId).data?.cloudSync ?? false;
  const engine = useStudioSettings().compactionEngine;
  return (message: string) => hidesCloudSyncNotice(message, cloud, engine);
}

function MemoryBadgeModule({ environmentId }: { readonly environmentId: EnvironmentId }) {
  const gt = useGT();
  const state = useMemoryState(environmentId);
  const badge = "rounded-full px-2 py-0.5 font-medium text-xs";
  return (
    <span className="flex flex-wrap items-center gap-1" data-memory-status="">
      {state.local ? (
        <span className={`${badge} bg-success/16 text-success-foreground`}>
          {gt`Connected: local memory and compaction (100% free)`}
        </span>
      ) : null}
      {state.cloud ? (
        <span className={`${badge} bg-primary/25 text-foreground`}>
          {gt`Connected: paid Cloud Sync (claude-mem)`}
        </span>
      ) : null}
    </span>
  );
}

/** The two one-click ways to a connected memory. */
function MemoryActionsModule({
  environmentId,
  scope,
}: {
  readonly environmentId: EnvironmentId;
  readonly scope: SaverScope;
}) {
  const gt = useGT();
  const state = useMemoryState(environmentId);
  const [, setStore] = useSaverStore();
  // The project key is `environmentId:projectId`.
  const projectId = scope.projectKey?.slice(environmentId.length + 1) as ProjectId | undefined;
  const cwd = projectId
    ? readProject(scopeProjectRef(environmentId, projectId))?.workspaceRoot
    : undefined;
  return (
    <span className="flex flex-wrap items-center gap-1">
      <Button
        type="button"
        size="xs"
        variant={state.local ? "outline" : "default"}
        disabled={state.local}
        onClick={() => {
          writeStudioSettings({ compactionEngine: "local" });
          setStore((current) =>
            writeSaver(current, scope, { enabled: true, compaction: true, window: false }),
          );
        }}
      >
        {gt`Connect locally (100% free)`}
      </Button>
      <Button
        type="button"
        size="xs"
        variant="outline"
        disabled={state.cloud || cwd === undefined}
        onClick={() => {
          if (cwd !== undefined) useCloudSyncStore.setState({ target: { environmentId, cwd } });
        }}
      >
        {gt`Connect Cloud Sync (browser)`}
      </Button>
    </span>
  );
}

function CloudSync({
  environmentId,
  cwd,
}: {
  readonly environmentId: EnvironmentId;
  readonly cwd: string;
}) {
  const gt = useGT();
  const query = useMemoryQuery(environmentId);
  const connect = useAtomCommand(serverEnvironment.studioConnectCloudSync, {
    reportFailure: false,
  });
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const connected = query.data?.cloudSync ?? false;
  const { refresh } = query;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the approval happens in the browser, so the server is asked until it has the connection
  useEffect(() => {
    if (url === null || connected) return;
    const timer = window.setInterval(refresh, 4_000);
    return () => window.clearInterval(timer);
  }, [url, connected, refresh]);

  if (connected) return <p role="status">{gt`Cloud Sync is connected.`}</p>;
  return (
    <div className="flex flex-col gap-3 text-sm">
      <p>{gt`This runs claude-mem's sign-in on this machine and opens cmem.ai, where you approve the computer with a paid cmem.ai account.`}</p>
      <p className="text-warning-foreground">
        {gt`Once approved, claude-mem uploads your memories and prompts to that account, including this project's prompts of the last 30 days.`}
      </p>
      {url === null ? null : (
        <p role="status">
          {gt`Waiting for your approval.`}{" "}
          <a className="text-primary underline" href={url} target="_blank" rel="noreferrer">
            {gt`Open the approval page`}
          </a>
        </p>
      )}
      {error ? (
        <p role="alert" className="break-words text-destructive-foreground text-xs">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError(null);
            const result = await connect({ environmentId, input: { cwd } });
            setBusy(false);
            if (result._tag === "Success") {
              setUrl(result.value.url);
              return;
            }
            const cause = squashAtomCommandFailure(result);
            setError(cause instanceof Error ? cause.message : String(cause));
          }}
        >
          {gt`Continue to cmem.ai`}
        </Button>
        <a
          className="text-primary text-xs underline"
          href={ACCOUNT_PAGE}
          target="_blank"
          rel="noreferrer"
        >
          {gt`I don't have a cmem.ai account yet`}
        </a>
        {busy ? <Spinner aria-label={gt`Working…`} /> : null}
      </div>
    </div>
  );
}

function CloudSyncDialogModule() {
  const gt = useGT();
  const target = useCloudSyncStore((state) => state.target);
  return (
    <Dialog
      open={target !== null}
      onOpenChange={(open) => !open && useCloudSyncStore.setState({ target: null })}
    >
      <DialogPopup className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{gt`Connect Cloud Sync`}</DialogTitle>
        </DialogHeader>
        <DialogPanel>{target ? <CloudSync {...target} /> : null}</DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}

export const CloudSyncDialog = studioModule("CloudSyncDialog", CloudSyncDialogModule, {
  floating: true,
});
export const MemoryActions = studioModule("MemoryActions", MemoryActionsModule);
export const MemoryBadge = studioModule("MemoryBadge", MemoryBadgeModule);
