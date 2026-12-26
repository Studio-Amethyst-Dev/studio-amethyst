import {
  MessageSearchError,
  type MessageSearchInput,
  MessageSearchMatch,
} from "@t3tools/contracts/messageSearch";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";

/** The SQLite connection is shared and synchronous, so only the newest rows are read. */
const SCAN_LIMIT = 50_000;
const RESULT_LIMIT = 60;
const COSTLY_TOKENS = 100_000;
const LONG_CHARS = 2_000;
const SNIPPET_BEFORE = 60;
const SNIPPET_CHARS = 220;

const decodeMatches = Schema.decodeUnknownEffect(Schema.Array(MessageSearchMatch));

/** `%text%` with the pattern characters of `text` taken literally. */
const like = (text: string) => `%${text.replace(/[\\%_]/g, "\\$&")}%`;

export const searchMessages = Effect.fn("messageSearch.search")(
  function* (input: MessageSearchInput) {
    const sql = yield* SqlClient.SqlClient;
    const scoped = (alias: string) =>
      input.threadId === undefined
        ? sql``
        : sql`WHERE ${sql.literal(alias)}.thread_id = ${input.threadId}`;
    const has = (column: "hit.text", value: string) =>
      sql`${sql.literal(column)} LIKE ${like(value)} ESCAPE '\\'`;
    const attachment = (type: string) => sql`EXISTS (
      SELECT 1 FROM json_each(COALESCE(hit.attachments, '[]')) AS item
      WHERE json_extract(item.value, '$.type') = ${type}
        OR json_extract(item.value, '$.mimeType') LIKE ${`${type}/%`}
    )`;
    const code = sql`(hit.kind = 'file_change' OR instr(hit.text, '\`\`\`') > 0)`;

    const conditions = [sql`threads.deleted_at IS NULL`, sql`projects.deleted_at IS NULL`];
    if (input.text !== "") conditions.push(has("hit.text", input.text));
    if (input.projectId !== undefined) {
      conditions.push(sql`threads.project_id = ${input.projectId}`);
    }
    if (input.from === "user") conditions.push(sql`hit.kind = 'user'`);
    else if (input.from === "ai") conditions.push(sql`hit.kind <> 'user'`);
    else if (input.from !== undefined) {
      conditions.push(sql`(
        json_extract(runs.payload_json, '$.modelSelection.model') = ${input.from}
        OR json_extract(runs.payload_json, '$.providerInstanceId') = ${input.from}
      )`);
    }
    if (input.connector !== undefined) {
      conditions.push(
        sql`json_extract(runs.payload_json, '$.providerInstanceId') = ${input.connector}`,
      );
    }
    for (const wanted of input.contains) {
      if (wanted === "text") conditions.push(sql`hit.kind IN ('user', 'assistant')`);
      else if (wanted === "link") conditions.push(has("hit.text", "http"));
      else if (wanted === "code") conditions.push(code);
      else if (wanted === "reasoning") conditions.push(sql`hit.kind = 'reasoning'`);
      else if (wanted === "diff") conditions.push(sql`hit.kind = 'file_change'`);
      else conditions.push(attachment(wanted));
    }
    for (const flag of input.flags) {
      if (flag === "pinned") {
        conditions.push(sql`json_extract(threads.payload_json, '$.pinnedAt') IS NOT NULL`);
      } else if (flag === "code") conditions.push(code);
      else if (flag === "error") conditions.push(sql`hit.failed = 1`);
      else if (flag === "long") conditions.push(sql`length(hit.text) > ${LONG_CHARS}`);
      else {
        conditions.push(sql`EXISTS (
          SELECT 1 FROM orchestration_v2_projection_run_attempts AS attempts
          INNER JOIN orchestration_v2_projection_provider_turns AS turns
            ON turns.run_attempt_id = attempts.attempt_id
          WHERE attempts.run_id = hit.run_id
            AND COALESCE(json_extract(turns.payload_json, '$.turnTokenUsage.inputTokens'), 0)
              + COALESCE(json_extract(turns.payload_json, '$.turnTokenUsage.outputTokens'), 0)
              > ${COSTLY_TOKENS}
        )`);
      }
    }
    if (input.skill !== undefined) conditions.push(has("hit.text", `/${input.skill}`));
    if (input.software !== undefined) {
      conditions.push(
        sql`(${has("hit.text", `cli-anything-${input.software}`)} OR ${has("hit.text", `#${input.software}`)})`,
      );
    }
    if (input.after !== undefined) conditions.push(sql`hit.at >= ${input.after}`);
    if (input.before !== undefined) conditions.push(sql`hit.at < ${input.before}`);
    if (input.hourFrom !== undefined || input.hourTo !== undefined) {
      const hour = sql`CAST(strftime('%H', hit.at, ${`${input.utcOffsetMinutes} minutes`}) AS INTEGER)`;
      conditions.push(sql`${hour} BETWEEN ${input.hourFrom ?? 0} AND ${input.hourTo ?? 23}`);
    }

    const rows = yield* sql`
      WITH hit AS (
        SELECT * FROM (
          SELECT m.thread_id, m.run_id, m.message_id, m.role AS kind,
            COALESCE(json_extract(m.payload_json, '$.text'), '') AS text,
            json_extract(m.payload_json, '$.attachments') AS attachments,
            0 AS failed, m.created_at AS at
          FROM orchestration_v2_projection_messages AS m
          ${scoped("m")}
          ORDER BY m.rowid DESC LIMIT ${SCAN_LIMIT}
        )
        UNION ALL
        SELECT * FROM (
          SELECT i.thread_id, i.run_id, NULL AS message_id, i.type AS kind,
            COALESCE(
              json_extract(i.payload_json, '$.text'),
              json_extract(i.payload_json, '$.fileName'),
              json_extract(i.payload_json, '$.input'),
              json_extract(i.payload_json, '$.failure.message'),
              ''
            ) AS text,
            NULL AS attachments,
            (i.type = 'error' OR i.status = 'failed'
              OR COALESCE(json_extract(i.payload_json, '$.exitCode'), 0) <> 0) AS failed,
            i.updated_at AS at
          FROM orchestration_v2_projection_turn_items AS i
          ${scoped("i")}
          ${input.threadId === undefined ? sql`WHERE` : sql`AND`}
            i.type IN ('reasoning', 'file_change', 'command_execution', 'error')
          ORDER BY i.rowid DESC LIMIT ${SCAN_LIMIT}
        )
      )
      SELECT
        hit.thread_id AS "threadId",
        threads.project_id AS "projectId",
        threads.title AS "threadTitle",
        projects.title AS "projectTitle",
        COALESCE(hit.message_id, json_extract(runs.payload_json, '$.userMessageId')) AS "messageId",
        hit.kind AS "kind",
        json_extract(runs.payload_json, '$.modelSelection.model') AS "model",
        substr(
          hit.text,
          max(1, instr(lower(hit.text), lower(${input.text})) - ${SNIPPET_BEFORE}),
          ${SNIPPET_CHARS}
        ) AS "snippet",
        hit.at AS "at"
      FROM hit
      INNER JOIN orchestration_v2_projection_threads AS threads ON threads.thread_id = hit.thread_id
      INNER JOIN projection_projects AS projects ON projects.project_id = threads.project_id
      LEFT JOIN orchestration_v2_projection_runs AS runs ON runs.run_id = hit.run_id
      WHERE ${sql.and(conditions)}
      ORDER BY hit.at DESC
      LIMIT ${RESULT_LIMIT}
    `;
    return { matches: yield* decodeMatches(rows) };
  },
  Effect.mapError((cause) => new MessageSearchError({ cause })),
);
