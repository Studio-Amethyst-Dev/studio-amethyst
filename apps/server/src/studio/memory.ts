import { StudioError } from "@t3tools/contracts/studio";
import * as HostProcess from "@t3tools/shared/HostProcess";
import { resolveSpawnCommand } from "@t3tools/shared/shell";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

const Json = Schema.decodeUnknownOption(
  Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown)),
);

const record = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};

/** Cloud sync is on once claude-mem holds both the sync token and the account id. */
export function cloudSyncConfigured(settingsJson: string): boolean {
  const document = Option.getOrElse(Json(settingsJson.replace(/^﻿/, "")), () => ({}));
  // claude-mem also writes its settings under an `env` key.
  const settings = { ...record(document), ...record(record(document).env) };
  return ["CLAUDE_MEM_CLOUD_SYNC_TOKEN", "CLAUDE_MEM_CLOUD_SYNC_USER_ID"].every(
    (name) => typeof settings[name] === "string" && settings[name] !== "",
  );
}

/** The approval page `claude-mem sync setup` prints. */
export const approvalUrl = (line: string): string | null =>
  /https:\/\/(?:[\w-]+\.)*cmem\.ai\/\S*pairing=[\w.~%-]+\S*/.exec(line)?.[0] ?? null;

const dataDirectory = Effect.gen(function* () {
  const path = yield* Path.Path;
  const environment = yield* HostProcess.Environment;
  const home = environment.USERPROFILE ?? environment.HOME ?? "";
  return { home, data: environment.CLAUDE_MEM_DATA_DIR ?? path.join(home, ".claude-mem") };
});

export const memoryStatus = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const { data } = yield* dataDirectory;
  const settings = yield* fs.readFileString(path.join(data, "settings.json")).pipe(Effect.option);
  return {
    installed: Option.isSome(settings),
    cloudSync: Option.isSome(settings) && cloudSyncConfigured(settings.value),
  };
});

/** The claude-mem release in use here, so connecting does not upgrade it. */
const installedVersion = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const { home } = yield* dataDirectory;
  const document = yield* fs
    .readFileString(path.join(home, ".claude", "plugins", "installed_plugins.json"))
    .pipe(Effect.orElseSucceed(() => ""));
  const plugins = record(record(Option.getOrElse(Json(document), () => ({}))).plugins);
  const installs = plugins["claude-mem@thedotmack"];
  const version = record(Array.isArray(installs) ? installs[0] : undefined).version;
  return typeof version === "string" && /^[\w.-]+$/.test(version) ? version : "latest";
});

/** A sign-in the user never finishes must not leave a process behind. */
const APPROVAL_TIMEOUT = "15 minutes";
let connecting: string | null = null;

/**
 * Runs claude-mem's own sign-in, which opens cmem.ai and writes the connection once the user
 * approves. Returns as soon as the approval page is known; the process keeps waiting for it.
 */
export const connectCloudSync = Effect.fn("studio.connectCloudSync")(function* (cwd: string) {
  if (connecting !== null) return { url: connecting };
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const version = yield* installedVersion;
  const command = yield* resolveSpawnCommand("npx", [
    "--yes",
    `claude-mem@${version}`,
    "sync",
    "setup",
  ]);
  const found = yield* Deferred.make<string, StudioError>();
  let output = "";
  const run = Effect.gen(function* () {
    const child = yield* spawner.spawn(
      ChildProcess.make(command.command, command.args, { cwd, shell: command.shell }),
    );
    yield* child.all.pipe(
      Stream.decodeText(),
      Stream.splitLines,
      Stream.runForEach((line) => {
        output = `${output}\n${line}`.slice(-600);
        const url = approvalUrl(line);
        if (url === null) return Effect.void;
        connecting = url;
        return Deferred.succeed(found, url);
      }),
    );
  }).pipe(
    Effect.scoped,
    Effect.timeout(APPROVAL_TIMEOUT),
    Effect.ignore,
    Effect.ensuring(
      Effect.suspend(() => {
        connecting = null;
        return Deferred.fail(
          found,
          new StudioError({ detail: output.trim() || "claude-mem did not start." }),
        );
      }),
    ),
  );
  yield* Effect.forkDetach(run);
  return { url: yield* Deferred.await(found) };
});
