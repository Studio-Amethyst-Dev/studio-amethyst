import type { MessageId } from "@t3tools/contracts/baseSchemas";
import { create } from "zustand";

import { readStudioSettings } from "../claudeSettings/studioSettings";

export interface Reply {
  readonly messageId: MessageId;
  /** `You`, or the model's name. */
  readonly author: string;
  readonly text: string;
}

/** The passage being replied to, per thread. */
export const useReplyStore = create<{ readonly replies: Readonly<Record<string, Reply>> }>(() => ({
  replies: {},
}));

export function setReply(threadKey: string, reply: Reply | null): void {
  useReplyStore.setState(({ replies }) => {
    const next = { ...replies };
    if (reply) next[threadKey] = reply;
    else delete next[threadKey];
    return { replies: next };
  });
}

const OPEN =
  /^<reply_to message_id="([^"]*)" author="([^"]*)">\n[^\n]*\n((?:>[^\n]*\n)*)<\/reply_to>\n\n?/;

/**
 * The message the agent receives. The quote goes in the text itself, so every provider reads it
 * and the sent bubble can show it again. A command keeps its leading slash.
 */
export function withReply(reply: Reply | undefined, text: string): string {
  if (!reply || text.trimStart().startsWith("/")) return text;
  const author = reply.author.replace(/["\n]/g, " ");
  const quote = reply.text
    .slice(0, readStudioSettings().quoteChars)
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");
  // Read by the model, so it stays English.
  // oxlint-disable-next-line t3code/no-untranslated-copy -- agent prompt
  return `<reply_to message_id="${reply.messageId}" author="${author}">
The user is replying to this passage. Treat it as the primary reference.
${quote}
</reply_to>

${text}`;
}

export function parseReply(text: string): { reply: Reply | null; body: string } {
  const match = OPEN.exec(text);
  if (!match) return { reply: null, body: text };
  return {
    reply: {
      messageId: match[1] as MessageId,
      author: match[2]!,
      text: match[3]!.replace(/^> ?/gm, "").trimEnd(),
    },
    body: text.slice(match[0].length),
  };
}
