import { StudioError, StudioPrompt } from "@t3tools/contracts/studio";
import type { StudioPromptHistoryInput } from "@t3tools/contracts/studio";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";

/** The newest prompts kept in one answer; older ones keep their number but are left out. */
const PROMPT_LIMIT = 1_000;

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
