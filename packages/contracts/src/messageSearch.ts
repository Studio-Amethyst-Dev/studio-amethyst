import * as Schema from "effect/Schema";

import { MessageId, ProjectId, ThreadId, TrimmedNonEmptyString } from "./baseSchemas.ts";

export const MESSAGE_SEARCH_CONTAINS = [
  "text",
  "link",
  "image",
  "video",
  "file",
  "code",
  "reasoning",
  "diff",
] as const;

export const MESSAGE_SEARCH_FLAGS = ["pinned", "code", "error", "costly", "long"] as const;

const Term = Schema.String.check(Schema.isMaxLength(200));

export const MessageSearchInput = Schema.Struct({
  text: Term,
  threadId: Schema.optional(ThreadId),
  projectId: Schema.optional(ProjectId),
  /** `user`, `ai`, or a model or provider account id. */
  from: Schema.optional(Term),
  contains: Schema.Array(Schema.Literals(MESSAGE_SEARCH_CONTAINS)),
  flags: Schema.Array(Schema.Literals(MESSAGE_SEARCH_FLAGS)),
  connector: Schema.optional(Term),
  skill: Schema.optional(Term),
  software: Schema.optional(Term),
  /** ISO instants, inclusive start and exclusive end. */
  after: Schema.optional(Term),
  before: Schema.optional(Term),
  /** Hours of the searcher's day, inclusive. */
  hourFrom: Schema.optional(Schema.Int),
  hourTo: Schema.optional(Schema.Int),
  utcOffsetMinutes: Schema.Int,
});
export type MessageSearchInput = typeof MessageSearchInput.Type;

export const MessageSearchMatch = Schema.Struct({
  threadId: ThreadId,
  projectId: ProjectId,
  threadTitle: Schema.String,
  projectTitle: Schema.String,
  /** The message to scroll to; null when the hit has none to anchor on. */
  messageId: Schema.NullOr(MessageId),
  kind: TrimmedNonEmptyString,
  model: Schema.NullOr(Schema.String),
  snippet: Schema.String,
  at: Schema.String,
});
export type MessageSearchMatch = typeof MessageSearchMatch.Type;

export const MessageSearchResult = Schema.Struct({
  matches: Schema.Array(MessageSearchMatch),
});
export type MessageSearchResult = typeof MessageSearchResult.Type;

export class MessageSearchError extends Schema.TaggedError<MessageSearchError>()(
  "MessageSearchError",
  { cause: Schema.optional(Schema.Defect()) },
) {
  override get message() {
    return "The message search failed.";
  }
}
