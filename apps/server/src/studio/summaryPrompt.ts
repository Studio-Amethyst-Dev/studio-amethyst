/** What a free or local model is asked when it compacts a conversation. */
export const studioSummaryPrompt = (history: string) =>
  `Summarize the earlier part of a coding conversation so another assistant can continue it. Keep what the user asked for, decisions taken, files changed, errors and what is left to do. Be concise and factual, in the conversation's language. Do not invent anything.

<history>
${history}
</history>`;
