import { StudioError, StudioPrompt, StudioTranscript } from "@t3tools/contracts/studio";
import type { StudioPromptHistoryInput, StudioTranscriptInput } from "@t3tools/contracts/studio";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";

/** The newest prompts kept in one answer; older ones keep their number but are left out. */
const PROMPT_LIMIT = 1_000;

const decodeTranscript = Schema.decodeUnknownEffect(StudioTranscript);
const decodePrompts = Schema.decodeUnknownEffect(Schema.Array(StudioPrompt));

/** What the user typed, in a thread or across a project. Agent and scheduled messages are not theirs. */
export const promptHistory = Effect.fn("studio.promptHistory")(
  function* (input: StudioPromptHistoryInput) {
    const sql = yield* SqlClient.SqlClient;
    const scope =
      input.scope === "thread"
        ? sql`m.thread_id = ${input.id}`
        : sql`threads.project_id = ${input.id}`;
    const rows = yield* sql`
      SELECT * FROM (
        SELECT
          m.message_id AS "messageId",
          m.thread_id AS "threadId",
          threads.title AS "threadTitle",
          COALESCE(json_extract(m.payload_json, '$.text'), '') AS "text",
          m.created_at AS "at",
          ROW_NUMBER() OVER (ORDER BY m.created_at, m.message_id) AS "number"
        FROM orchestration_v2_projection_messages AS m
        INNER JOIN orchestration_v2_projection_threads AS threads ON threads.thread_id = m.thread_id
        WHERE ${scope}
          AND threads.deleted_at IS NULL
          AND m.role = 'user'
          AND COALESCE(json_extract(m.payload_json, '$.createdBy'), 'user') = 'user'
          AND json_extract(m.payload_json, '$.scheduledTaskId') IS NULL
        ORDER BY "number" DESC
        LIMIT ${PROMPT_LIMIT}
      )
      ORDER BY "number"
    `;
    return { prompts: yield* decodePrompts(rows) };
  },
  Effect.mapError((cause) => new StudioError({ detail: "Could not read the prompts.", cause })),
);

/** A whole discussion, including what a client's window of it leaves out. */
export const transcript = Effect.fn("studio.transcript")(
  function* (input: StudioTranscriptInput) {
    const sql = yield* SqlClient.SqlClient;
    const threads = yield* sql<{ readonly title: string }>`
      SELECT title FROM orchestration_v2_projection_threads
      WHERE thread_id = ${input.threadId} AND deleted_at IS NULL
    `;
    if (threads.length === 0) {
      return yield* new StudioError({ detail: "This discussion no longer exists." });
    }
    const messages = yield* sql`
      SELECT
        role AS "role",
        COALESCE(json_extract(payload_json, '$.text'), '') AS "text",
        created_at AS "at"
      FROM orchestration_v2_projection_messages
      WHERE thread_id = ${input.threadId}
      ORDER BY created_at, message_id
    `;
    return yield* decodeTranscript({ title: threads[0]!.title, messages });
  },
  Effect.mapError((cause) => new StudioError({ detail: "Could not read the discussion.", cause })),
);
