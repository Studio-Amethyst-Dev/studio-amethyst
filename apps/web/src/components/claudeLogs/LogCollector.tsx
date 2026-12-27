// Logs are written in English on purpose: they are pasted into bug reports.
/* oxlint-disable t3code/no-untranslated-copy */
import { useAtomValue } from "@effect/atom-react";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { useParams } from "@tanstack/react-router";
import { useEffect } from "react";

import { useQuietThreadProjection, useQuietThreadShells } from "../../state/entities";
import { useEnvironments } from "../../state/environments";
import { primaryServerProvidersAtom } from "../../state/server";
import { addLog, setLogContext } from "../../studioLogs";
import { resolveThreadRouteRef } from "../../threadRoutes";
import { useAutoStore } from "../claudeAuto/store";
import { studioModule } from "../claudeNotice/StudioErrorBoundary";
import { asText, skillOfCall } from "../claudeSkills/failures";

const RECONNECT =
  "Open “Connect an AI account” and reconnect this account, then check that the service is reachable.";

const CONNECTED_KEY = "t3code:studio-connected:v1";

/** The connectors that have worked on this device: only their failures are essential. */
function readConnected(): Set<string> {
  try {
    return new Set(JSON.parse(window.localStorage.getItem(CONNECTED_KEY) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}

/** Records the incidents the app already knows about, wherever the user is. */
function LogCollectorModule() {
  const providers = useAtomValue(primaryServerProvidersAtom);
  const threads = useQuietThreadShells();
  const { environments } = useEnvironments();
  const ref = useParams({ strict: false, select: resolveThreadRouteRef });
  const projection = useQuietThreadProjection(ref)?.projection;
  const selection = projection?.thread.modelSelection;
  const context = selection ? `${selection.instanceId} / ${selection.model}` : "";
  const { store: auto } = useAutoStore();

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- tells the log store what is on screen
  useEffect(() => setLogContext(context), [context]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- records connector failures in localStorage
  useEffect(() => {
    const connected = readConnected();
    for (const provider of providers) {
      if (!provider.enabled) continue;
      const signedOut = provider.auth.status === "unauthenticated";
      if (provider.status === "ready" && !signedOut) connected.add(provider.instanceId);
      if (provider.status !== "error" && !signedOut) continue;
      const essential =
        connected.has(provider.instanceId) || provider.instanceId === selection?.instanceId;
      const reason = provider.message ?? (signedOut ? "Not signed in." : "No reason given.");
      addLog({
        key: `connector:${essential ? "essential:" : ""}${provider.instanceId}:${reason}`,
        level: essential ? "essential" : "secondary",
        summary: `The connector "${provider.instanceId}" is not working: ${reason}`,
        fix: RECONNECT,
        details: [
          `Source: connector`,
          `Driver: ${provider.driver}`,
          `Status: ${provider.status}`,
          `Authentication: ${provider.auth.status}`,
          `Version: ${provider.version ?? "(unknown)"}`,
        ].join("\n"),
      });
    }
    try {
      window.localStorage.setItem(CONNECTED_KEY, JSON.stringify([...connected]));
    } catch {
      // Without storage a failure counts as essential only for the connector on screen.
    }
  }, [providers, selection?.instanceId]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- records failed connections in localStorage
  useEffect(() => {
    for (const environment of environments) {
      const error = environment.connection.error;
      if (!error) continue;
      addLog({
        key: `connection:${environment.environmentId}:${error}`,
        summary: `The connection to "${environment.label}" failed: ${error}`,
        fix: "Check that the T3 Code server is running and reachable, then reconnect from Settings.",
        details: [
          `Source: connection`,
          `Environment: ${environment.environmentId}`,
          `Phase: ${environment.connection.phase}`,
        ].join("\n"),
      });
    }
  }, [environments]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- records failed sessions in localStorage
  useEffect(() => {
    for (const thread of threads) {
      const runtime = thread.runtime;
      if (runtime?.status !== "failed") continue;
      const limit = runtime.lastErrorClass === "usage_limit";
      // While the watch is retrying it, a failure is a diagnostic; the watch records the last one.
      const queue = auto.queues[scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id))];
      const retried =
        auto.watchdog.enabled &&
        !limit &&
        (queue?.watched !== undefined ||
          queue?.interrupting !== undefined ||
          (queue?.attempts ?? 0) > 0);
      addLog({
        level: retried ? "secondary" : "essential",
        key: `session:${thread.id}:${runtime.lastErrorSource ?? runtime.updatedAt}`,
        summary: `The session of "${thread.title}" failed: ${runtime.lastError ?? "no message was given."}`,
        fix: limit
          ? "The usage limit is reached. Wait for it to reset, or switch to another account."
          : "Open the discussion and send the message again. If it keeps failing, reconnect the account.",
        details: [
          `Source: session`,
          `Thread: ${thread.id}`,
          `Connector: ${thread.modelSelection.instanceId}`,
          `Model: ${thread.modelSelection.model}`,
          `Error class: ${runtime.lastErrorClass ?? "(none)"}`,
          `Error code: ${runtime.lastErrorCode ?? "(none)"}`,
          `Failed at: ${runtime.updatedAt}`,
        ].join("\n"),
      });
    }
    // The key records a failure once, so it keeps the level it arrived with.
  }, [threads, auto]);

  const turnItems = projection?.turnItems;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- records failed skills in localStorage
  useEffect(() => {
    for (const item of turnItems ?? []) {
      if (item.type !== "dynamic_tool" || item.status !== "failed") continue;
      const skill = skillOfCall(item.toolName, item.input);
      if (skill === null) continue;
      addLog({
        key: `skill:${item.id}`,
        summary: `The skill "${skill}" failed.`,
        fix: "Open the thread details, “Skill failures”, then “Expand” to check and reinstall it.",
        details: [
          `Source: skill`,
          `Thread: ${item.threadId}`,
          `Tool: ${item.toolName}`,
          "",
          "Output:",
          asText(item.output) || "(not loaded)",
        ].join("\n"),
      });
    }
  }, [turnItems]);

  return null;
}

export const LogCollector = studioModule("LogCollector", LogCollectorModule, { floating: true });
