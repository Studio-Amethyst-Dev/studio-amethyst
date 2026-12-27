import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { STUDIO_SUMMARY_MAX_CHARS } from "@t3tools/contracts/studio";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";

import { appAtomRegistry } from "../../rpc/atomRegistry";
import { environmentThreadDetails } from "../../state/threads";
import {
  effectiveSaver,
  memoryBlock,
  readSaverStore,
  routingInstruction,
  saverBlock,
  shouldStartFreshWindow,
} from "./saver";
import { compactDigest } from "./digest";
import { cachedSummary } from "./summaries";
import { readStudioSettings, usesModelSummary } from "../claudeSettings/studioSettings";

const NOTHING = { freshSession: false, prefix: "", savedTokens: 0 };

/** What the saver adds to the message about to be sent, and whether it starts a fresh session. */
export function planTokenSaving(input: {
  readonly threadRef: ScopedThreadRef;
  readonly projectKey: string | null;
  readonly text: string;
  readonly canStartFresh: boolean;
}) {
  const studio = readStudioSettings();
  const settings = effectiveSaver(readSaverStore(), {
    projectKey: input.projectKey,
    threadKey: scopedThreadKey(input.threadRef),
  });
  // A command is the provider's own; nothing goes in front of it.
  if (!settings.enabled || input.text.trimStart().startsWith("/")) return NOTHING;
  const projection = appAtomRegistry.get(
    environmentThreadDetails.threadAtom(input.threadRef),
  )?.projection;
  if (!projection) return NOTHING;

  const used =
    projection.providerTurns.findLast((turn) => turn.tokenUsage)?.tokenUsage?.usedTokens ?? 0;
  const parts: string[] = [];
  const digest =
    studio.compactionEngine !== "native" &&
    settings.compaction &&
    !settings.window &&
    used > settings.threshold;
  const freshSession = input.canStartFresh && (digest || shouldStartFreshWindow(settings, used));
  let savedTokens = 0;
  if (freshSession) {
    // Falls back to the local digest when no model summary is ready.
    const summary =
      digest && usesModelSummary(studio.compactionEngine)
        ? cachedSummary(scopedThreadKey(input.threadRef), projection.runs)
        : undefined;
    const memory = digest
      ? compactDigest({
          messages: projection.messages,
          items: projection.turnItems,
          keptTurns: studio.keptTurns,
          summary,
        })
      : memoryBlock(
          projection.messages,
          projection.turnItems.flatMap((item) =>
            item.type === "file_change" ? [item.fileName] : [],
          ),
          settings.keptMessages,
        );
    parts.push(memory);
    // Four characters a token: the old context goes, the carried block comes in.
    savedTokens = used - Math.ceil(memory.length / 4);
    // A summary model that is not on this machine read the history and wrote the summary.
    const local = studio.compactionEngine === "model" && studio.summarySource === "ollama";
    if (summary !== undefined && !local) {
      savedTokens -=
        Math.min(used, STUDIO_SUMMARY_MAX_CHARS / 4) + Math.ceil(String(summary).length / 4);
    }
    savedTokens = Math.max(0, savedTokens);
  }
  if (settings.routing && settings.routingModel) {
    const instruction = routingInstruction(settings.routingModel);
    // The conversation keeps the instruction once it has it.
    const known =
      !freshSession && projection.messages.some((message) => message.text.includes(instruction));
    if (!known) parts.push(instruction);
  }
  return {
    freshSession,
    prefix: parts.length === 0 ? "" : saverBlock(parts.join("\n\n")),
    savedTokens,
  };
}
