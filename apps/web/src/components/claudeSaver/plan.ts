import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";

import { appAtomRegistry } from "../../rpc/atomRegistry";
import { environmentThreadDetails } from "../../state/threads";
import {
  memoryBlock,
  readSaverStore,
  resolveSaver,
  routingInstruction,
  saverBlock,
  shouldStartFreshWindow,
} from "./saver";

const NOTHING = { freshSession: false, prefix: "", savedTokens: 0 };

/** What the saver adds to the message about to be sent, and whether it starts a fresh session. */
export function planTokenSaving(input: {
  readonly threadRef: ScopedThreadRef;
  readonly projectKey: string | null;
  readonly text: string;
  readonly canStartFresh: boolean;
}) {
  const settings = resolveSaver(readSaverStore(), {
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
  const freshSession = input.canStartFresh && shouldStartFreshWindow(settings, used);
  let savedTokens = 0;
  if (freshSession) {
    const changed = projection.turnItems.flatMap((item) =>
      item.type === "file_change" ? [item.fileName] : [],
    );
    const memory = memoryBlock(projection.messages, changed, settings.keptMessages);
    parts.push(memory);
    // Four characters a token: the old context goes, the carried block comes in.
    savedTokens = used - Math.ceil(memory.length / 4);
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
