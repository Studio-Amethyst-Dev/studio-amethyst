import { expect, it } from "@effect/vitest";
import type { MessageSearchInput } from "@t3tools/contracts/messageSearch";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import * as SqlitePersistence from "../persistence/Sqlite.ts";
import { searchMessages } from "./messageSearch.ts";

const query = (overrides: Partial<MessageSearchInput> = {}): MessageSearchInput => ({
  text: "",
  contains: [],
  flags: [],
  utcOffsetMinutes: 0,
  ...overrides,
});

const seed = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`INSERT INTO projection_projects
    (project_id, title, workspace_root, scripts_json, created_at, updated_at)
    VALUES ('p1', 'Studio', '/p', '[]', '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z')`;
  yield* sql`INSERT INTO orchestration_v2_projection_threads
    (thread_id, project_id, title, default_provider, runtime_mode, interaction_mode,
     created_at, updated_at, payload_json)
    VALUES ('t1', 'p1', 'Scene', 'claudeAgent', 'full-access', 'default',
     '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z',
     '{"pinnedAt":"2026-12-01T00:00:00.000Z"}')`;
  yield* sql`INSERT INTO orchestration_v2_projection_runs
    (run_id, thread_id, ordinal, provider, status, requested_at, payload_json)
    VALUES ('r1', 't1', 1, 'claudeAgent', 'completed', '2026-12-20T10:00:00.000Z',
     '{"userMessageId":"m1","providerInstanceId":"claudeAgent","modelSelection":{"model":"opus"}}')`;
  const message = (id: string, role: string, payload: string, at: string) =>
    sql`INSERT INTO orchestration_v2_projection_messages
      (message_id, thread_id, run_id, role, streaming, created_at, updated_at, payload_json)
      VALUES (${id}, 't1', 'r1', ${role}, 0, ${at}, ${at}, ${payload})`;
  yield* message(
    "m1",
    "user",
    '{"text":"Render a 100% red cube /blender-3d-studio #blender","attachments":[{"type":"image"}]}',
    "2026-12-20T10:00:00.000Z",
  );
  yield* message(
    "m2",
    "assistant",
    '{"text":"Here is the script:\\n```py\\nimport bpy\\n``` see http://x"}',
    "2026-12-21T22:00:00.000Z",
  );
  yield* sql`INSERT INTO orchestration_v2_projection_turn_items
    (turn_item_id, thread_id, run_id, ordinal, type, status, updated_at, payload_json)
    VALUES ('i1', 't1', 'r1', 1, 'command_execution', 'completed', '2026-12-21T09:00:00.000Z',
     '{"input":"blender -b","exitCode":1}')`;
});

const ids = (input: MessageSearchInput) =>
  searchMessages(input).pipe(
    Effect.map(({ matches }) => matches.map((match) => `${match.kind}:${match.messageId}`)),
  );

it.layer(SqlitePersistence.layerMemory)("messageSearch", (it) => {
  it.effect("filters by text, author, content, flag, date and hour", () =>
    Effect.gen(function* () {
      yield* seed;
      const all = yield* searchMessages(query());
      expect(all.matches.map((match) => match.kind)).toEqual([
        "assistant",
        "command_execution",
        "user",
      ]);
      expect(all.matches[0]).toMatchObject({
        projectTitle: "Studio",
        threadTitle: "Scene",
        model: "opus",
      });

      // A percent sign is text, not a pattern.
      expect(yield* ids(query({ text: "100%" }))).toEqual(["user:m1"]);
      expect(yield* ids(query({ text: "1%e" }))).toEqual([]);
      expect(yield* ids(query({ from: "user" }))).toEqual(["user:m1"]);
      expect(yield* ids(query({ from: "opus", contains: ["code"] }))).toEqual(["assistant:m2"]);
      expect(yield* ids(query({ from: "gemini" }))).toEqual([]);
      expect(yield* ids(query({ contains: ["image"] }))).toEqual(["user:m1"]);
      expect(yield* ids(query({ contains: ["link"] }))).toEqual(["assistant:m2"]);
      // A failed command anchors on the message that started its turn.
      expect(yield* ids(query({ flags: ["error"] }))).toEqual(["command_execution:m1"]);
      expect(yield* ids(query({ flags: ["pinned"], skill: "blender-3d-studio" }))).toEqual([
        "user:m1",
      ]);
      expect(yield* ids(query({ software: "blender" }))).toEqual(["user:m1"]);
      expect(
        yield* ids(
          query({ after: "2026-12-21T00:00:00.000Z", before: "2026-12-22T00:00:00.000Z" }),
        ),
      ).toEqual(["assistant:m2", "command_execution:m1"]);
      // 22:00 UTC is 23:00 for a searcher one hour ahead.
      expect(yield* ids(query({ hourFrom: 23, hourTo: 23, utcOffsetMinutes: 60 }))).toEqual([
        "assistant:m2",
      ]);
      expect(yield* ids(query({ threadId: "other" as never }))).toEqual([]);
    }),
  );
});
