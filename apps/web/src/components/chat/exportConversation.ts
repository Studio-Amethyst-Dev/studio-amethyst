import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type * as AtomRegistry from "effect/reactivity/AtomRegistry";

import { environmentThreadDetails } from "../../state/threads";

/** Downloads the loaded messages of a thread as Markdown. */
export function exportConversation(
  registry: AtomRegistry.AtomRegistry,
  threadRef: ScopedThreadRef,
): void {
  const projection = registry.get(environmentThreadDetails.threadAtom(threadRef))?.projection;
  if (!projection) return;
  const document_ = [
    `# ${projection.thread.title}`,
    ...projection.messages.map(
      (message) => `## ${message.role === "user" ? "User" : "Assistant"}\n\n${message.text}`,
    ),
  ].join("\n\n");
  const url = URL.createObjectURL(new Blob([`${document_}\n`], { type: "text/markdown" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${projection.thread.title.replace(/[^\p{L}\p{N}]+/gu, "-") || "conversation"}.md`;
  link.click();
  URL.revokeObjectURL(url);
}
