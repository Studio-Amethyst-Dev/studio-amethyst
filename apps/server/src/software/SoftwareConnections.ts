import {
  type SoftwareCheckDetails,
  type SoftwareConnectInput,
  type SoftwareConnectResult,
  SoftwareConnection,
  SoftwareError,
  SoftwareLogEntry,
  type SoftwareRemoveLogsInput,
  type SoftwareSnapshot,
} from "@t3tools/contracts/software";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";

import * as ServerConfig from "../config.ts";
import * as ProcessRunner from "../processRunner.ts";
import * as SkillLibrary from "../skills/SkillLibrary.ts";
import { findCommand } from "./findCommand.ts";

const isSoftwareError = Schema.is(SoftwareError);
const MAX_LOG_ENTRIES = 500;
const MAX_OUTPUT_CHARS = 8_000;
const SKILL_NAME = "connected-software";

const State = Schema.fromJsonString(
  Schema.Struct({
    items: Schema.Array(SoftwareConnection),
    logs: Schema.Array(SoftwareLogEntry),
  }),
);

const decodeState = Schema.decodeEffect(State);
const encodeState = Schema.encodeEffect(State);

/** Names whose CLI-Anything catalogue entry is spelled differently. */
const CATALOGUE_NAMES: Readonly<Record<string, string>> = {
  obs: "obs-studio",
  obs64: "obs-studio",
  soffice: "libreoffice",
};

/** Catalogue bridges that drive another program than the one they are named after. */
const BRIDGE_DEPENDENCIES: Readonly<Record<string, string>> = { audacity: "sox" };

/** The catalogue name a software's bridge would have: "GIMP 2.10" becomes "gimp". */
export function bridgeName(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/(-\d+)+$/, "");
  return CATALOGUE_NAMES[slug] ?? slug;
}

export class SoftwareConnections extends Context.Service<
  SoftwareConnections,
  {
    readonly list: Effect.Effect<SoftwareSnapshot, SoftwareError>;
    /** Installs the bridge when needed, then verifies it. */
    readonly connect: (
      input: SoftwareConnectInput,
    ) => Effect.Effect<SoftwareConnectResult, SoftwareError>;
    /** Verifies without installing anything. */
    readonly test: (id: string) => Effect.Effect<SoftwareConnectResult, SoftwareError>;
    readonly remove: (id: string) => Effect.Effect<SoftwareSnapshot, SoftwareError>;
    /** Deletes one log entry, or the whole history when none is named. */
    readonly removeLogs: (
      input: SoftwareRemoveLogsInput,
    ) => Effect.Effect<SoftwareSnapshot, SoftwareError>;
  }
>()("t3/software/SoftwareConnections") {}

export const make = Effect.fn("SoftwareConnections.make")(function* (options: {
  readonly findCommand: (name: string) => Effect.Effect<string | null>;
  /** Told the new list, so agents can be told what is connected. */
  readonly publish: (items: ReadonlyArray<SoftwareConnection>) => Effect.Effect<void>;
}) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const runner = yield* ProcessRunner.ProcessRunner;
  const { baseDir } = yield* ServerConfig.ServerConfig;
  const file = path.join(baseDir, "connected-software.json");
  const lock = yield* Semaphore.make(1);

  const read = Effect.gen(function* () {
    if (!(yield* fs.exists(file))) return { items: [], logs: [] } satisfies SoftwareSnapshot;
    return yield* decodeState(yield* fs.readFileString(file));
  });
  const write = Effect.fn("SoftwareConnections.write")(function* (state: SoftwareSnapshot) {
    yield* fs.makeDirectory(baseDir, { recursive: true });
    yield* fs.writeFileString(file, yield* encodeState(state));
  });

  const runCommand = Effect.fn("SoftwareConnections.runCommand")(function* (
    executable: string,
    args: ReadonlyArray<string>,
    label: string,
    timeout: "20 seconds" | "5 minutes",
  ) {
    return yield* runner
      .run({
        command: executable,
        args: [...args],
        timeout,
        timeoutBehavior: "timedOutResult",
        maxOutputBytes: 256_000,
        outputMode: "truncate",
      })
      .pipe(
        Effect.map((output) => ({
          command: label,
          exitCode: output.code === null ? null : Number(output.code),
          stdout: output.stdout.slice(-MAX_OUTPUT_CHARS),
          stderr: output.stderr.slice(-MAX_OUTPUT_CHARS),
          timedOut: output.timedOut,
        })),
        Effect.catch((error) =>
          Effect.succeed({
            command: label,
            exitCode: null,
            stdout: "",
            stderr: String(error.message),
            timedOut: false,
          }),
        ),
      );
  });

  const verify = Effect.fn("SoftwareConnections.verify")(function* (
    name: string,
    softwarePath: string,
    install: boolean,
  ) {
    let details: SoftwareCheckDetails = {
      checkedPath: softwarePath,
      command: null,
      exitCode: null,
      stdout: "",
      stderr: "",
    };
    const problem = (explanation: string, pathIsValid = true) => ({
      status: "problem" as const,
      explanation,
      details,
      pathIsValid,
    });

    const stat = yield* fs.stat(softwarePath).pipe(Effect.option);
    if (stat._tag === "None") {
      return problem(
        `Nothing was found at this path. Check that ${name} is installed and that the path is complete.`,
        false,
      );
    }
    // Windows reports no execute bits.
    if (stat.value.type === "File" && path.sep === "/" && (stat.value.mode & 0o111) === 0) {
      return problem(`${name} is there, but this account is not allowed to run it.`);
    }
    const bridge = bridgeName(name);
    if (bridge === "") return problem("Give the software a name with letters or numbers.", false);
    const executable = `cli-anything-${bridge}`;
    let found = yield* options.findCommand(executable);
    if (found === null && install) {
      const hub = yield* options.findCommand("cli-hub");
      if (hub === null) {
        return problem(
          "CLI-Anything is not installed on this computer. Install Python 3.10 or newer, run `pip install cli-anything-hub`, then connect again.",
        );
      }
      const result = yield* runCommand(
        hub,
        ["install", bridge],
        `cli-hub install ${bridge}`,
        "5 minutes",
      );
      const { timedOut, ...ran } = result;
      details = { ...details, ...ran };
      found = yield* options.findCommand(executable);
      if (found === null && (timedOut || result.exitCode !== 0)) {
        return problem(
          timedOut
            ? "Installing the CLI-Anything bridge took too long and was stopped."
            : `CLI-Anything could not install a bridge for "${bridge}". Its catalogue may not have one: an AI agent can then generate it with the CLI-Anything plugin (/cli-anything).`,
        );
      }
    }
    // A bridge cli-hub vouches for but that cannot be found by name is run through cli-hub.
    let hub: string | null = null;
    if (found === null) {
      hub = yield* options.findCommand("cli-hub");
      const info =
        hub === null
          ? null
          : yield* runCommand(hub, ["info", bridge], `cli-hub info ${bridge}`, "20 seconds");
      if (info?.exitCode !== 0 || !/Status:\s*installed/i.test(info.stdout)) {
        return problem(
          `The command ${executable} was not found on the PATH, in Python's Scripts folders or in cli-hub. ${name} is not linked to CLI-Anything.`,
        );
      }
    }
    const dependency = BRIDGE_DEPENDENCIES[bridge];
    if (dependency !== undefined && (yield* options.findCommand(dependency)) === null) {
      return problem(`A dependency is missing: the ${name} bridge needs "${dependency}".`);
    }
    // As an agent has to type it: a command found off the PATH needs its full path.
    const program = found ?? hub!;
    const launch = found === null ? ["launch", bridge] : [];
    const invocation = [program.includes(" ") ? `"${program}"` : program, ...launch].join(" ");
    const { timedOut, ...ran } = yield* runCommand(
      program,
      [...launch, "--help"],
      `${invocation} --help`,
      "20 seconds",
    );
    details = { ...details, ...ran };
    if (timedOut || ran.exitCode !== 0) {
      return problem(
        timedOut
          ? "The CLI-Anything bridge did not answer within 20 seconds."
          : `The CLI-Anything bridge starts but fails. It may be missing a Python dependency.`,
      );
    }
    return {
      status: "ready" as const,
      explanation: `Everything works. Agents can drive ${name} with ${invocation}.`,
      details,
      pathIsValid: true,
    };
  });

  const now = DateTime.now.pipe(Effect.map(DateTime.formatIso));

  const check = Effect.fn("SoftwareConnections.check")(function* (
    action: "connect" | "test",
    input: SoftwareConnectInput,
  ) {
    const state = yield* read;
    const previous = state.items.find((item) => item.id === input.id);
    const { pathIsValid, ...result } = yield* verify(input.name, input.path, action === "connect");
    const at = yield* now;
    // A new entry whose path is wrong is not installed software, so it is not listed.
    const keep = previous !== undefined || pathIsValid;
    const id = previous?.id ?? `${bridgeName(input.name)}-${Date.parse(at).toString(36)}`;
    const item: SoftwareConnection = {
      id,
      name: input.name,
      path: input.path,
      checkedAt: at,
      ...result,
    };
    const items = !keep
      ? state.items
      : previous
        ? state.items.map((entry) => (entry.id === id ? item : entry))
        : [...state.items, item];
    const entry: SoftwareLogEntry = {
      at,
      level: result.status === "ready" ? "success" : keep ? "warning" : "error",
      action,
      software: input.name,
      message: result.explanation,
      details: result.details,
    };
    const next = { items, logs: [entry, ...state.logs].slice(0, MAX_LOG_ENTRIES) };
    yield* write(next);
    yield* options.publish(next.items);
    return {
      connected: result.status === "ready",
      explanation: result.explanation,
      snapshot: next,
    };
  });

  const test = Effect.fn("SoftwareConnections.testEntry")(function* (id: string) {
    const item = (yield* read).items.find((entry) => entry.id === id);
    if (!item) return yield* new SoftwareError({ operation: "find that software" });
    return yield* check("test", { id, name: item.name, path: item.path });
  });

  const remove = Effect.fn("SoftwareConnections.removeEntry")(function* (id: string) {
    const state = yield* read;
    const item = state.items.find((entry) => entry.id === id);
    if (!item) return state;
    const entry: SoftwareLogEntry = {
      at: yield* now,
      level: "success",
      action: "remove",
      software: item.name,
      message: "Removed from T3 Code. The software and its bridge stay installed on the computer.",
    };
    const next = {
      items: state.items.filter((other) => other.id !== id),
      logs: [entry, ...state.logs].slice(0, MAX_LOG_ENTRIES),
    };
    yield* write(next);
    yield* options.publish(next.items);
    return next;
  });

  const removeLogs = Effect.fn("SoftwareConnections.removeLogEntries")(function* (
    input: SoftwareRemoveLogsInput,
  ) {
    const state = yield* read;
    const { entry } = input;
    const logs =
      entry === undefined
        ? []
        : state.logs.filter(
            (log) =>
              log.at !== entry.at || log.software !== entry.software || log.action !== entry.action,
          );
    const next = { items: state.items, logs };
    yield* write(next);
    return next;
  });

  const locked = <A, E, R>(operation: string, effect: Effect.Effect<A, E, R>) =>
    lock
      .withPermits(1)(effect)
      .pipe(
        Effect.mapError((cause) =>
          isSoftwareError(cause) ? cause : new SoftwareError({ operation, cause }),
        ),
      );

  const connectLocked = Effect.fn("SoftwareConnections.connect")(
    (input: SoftwareConnectInput) => check("connect", input),
    (effect) => locked("connect the software", effect),
  );
  const testLocked = Effect.fn("SoftwareConnections.test")(
    (id: string) => test(id),
    (effect) => locked("test the software", effect),
  );
  const removeLocked = Effect.fn("SoftwareConnections.remove")(
    (id: string) => remove(id),
    (effect) => locked("remove the software", effect),
  );

  const removeLogsLocked = Effect.fn("SoftwareConnections.removeLogs")(
    (input: SoftwareRemoveLogsInput) => removeLogs(input),
    (effect) => locked("delete the logs", effect),
  );

  return SoftwareConnections.of({
    list: locked("read its list", read),
    connect: connectLocked,
    test: testLocked,
    remove: removeLocked,
    removeLogs: removeLogsLocked,
  });
});

/** What agents are told about the software that works. */
export function connectedSoftwareInstructions(items: ReadonlyArray<SoftwareConnection>) {
  return [
    "Software connected on this computer through CLI-Anything. Run a command with `--help` before using it. Ask before changing or deleting the user's files.",
    "",
    ...items.map((item) => {
      const command =
        item.details.command?.replace(/ --help$/, "") ?? `cli-anything-${bridgeName(item.name)}`;
      return `- ${item.name}: \`${command}\` (installed at ${item.path})`;
    }),
  ].join("\n");
}

export const layer = Layer.effect(
  SoftwareConnections,
  Effect.gen(function* () {
    const skills = yield* SkillLibrary.SkillLibrary;
    const services = yield* Effect.context<FileSystem.FileSystem | Path.Path>();
    const publish = Effect.fn("SoftwareConnections.publish")(
      function* (items: ReadonlyArray<SoftwareConnection>) {
        const ready = items.filter((item) => item.status === "ready");
        const existing = (yield* skills.list).find((skill) => skill.name === SKILL_NAME);
        if (ready.length === 0) {
          if (existing) yield* skills.remove(SKILL_NAME, null);
          return;
        }
        yield* skills.save(
          {
            name: SKILL_NAME,
            description: "The software installed on this computer that can be driven by command.",
            instructions: connectedSoftwareInstructions(ready),
            // Switching this skill off stays off.
            enabled: existing?.enabled ?? true,
          },
          null,
        );
      },
      Effect.catch((cause) =>
        Effect.logWarning("Could not tell agents about connected software.", { cause }),
      ),
    );
    return yield* make({
      findCommand: (name) =>
        findCommand(name).pipe(
          Effect.provide(services),
          Effect.orElseSucceed(() => null),
        ),
      publish,
    });
  }),
);
