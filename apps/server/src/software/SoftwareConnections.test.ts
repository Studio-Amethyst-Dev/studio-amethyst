import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

import * as ServerConfig from "../config.ts";
import * as ProcessRunner from "../processRunner.ts";
import * as SoftwareConnections from "./SoftwareConnections.ts";

interface Machine {
  /** Commands on the PATH. `cli-hub install x` adds `cli-anything-x` when it succeeds. */
  readonly commands: Set<string>;
  readonly ran: string[];
  installFails: boolean;
  helpExitCode: number;
  /** What `cli-hub info` prints. */
  hubInfo: string;
}

const machine = (commands: ReadonlyArray<string>): Machine => ({
  commands: new Set(commands),
  ran: [],
  installFails: false,
  helpExitCode: 0,
  hubInfo: "",
});

const output = (code: number) => ({
  stdout: "out",
  stderr: code === 0 ? "" : "boom",
  code: ChildProcessSpawner.ExitCode(code),
  timedOut: false,
  stdoutTruncated: false,
  stderrTruncated: false,
  stdoutInvalidUtf8: false,
  stderrInvalidUtf8: false,
});

const runner = (state: Machine) =>
  Layer.succeed(ProcessRunner.ProcessRunner, {
    run: (input) =>
      Effect.sync(() => {
        state.ran.push([input.command, ...input.args].join(" "));
        if (input.args[0] === "info") return { ...output(0), stdout: state.hubInfo };
        if (input.args[0] !== "install") return output(state.helpExitCode);
        if (state.installFails) return output(1);
        // With `hubInfo` set, the bridge installs somewhere it cannot be found by name.
        if (state.hubInfo === "") state.commands.add(`cli-anything-${input.args[1]}`);
        return output(0);
      }),
  });

const run = <A, E>(
  state: Machine,
  body: (context: {
    readonly software: SoftwareConnections.SoftwareConnections["Service"];
    readonly executable: string;
    readonly published: string[][];
  }) => Effect.Effect<A, E>,
) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const folder = yield* fs.makeTempDirectoryScoped({ prefix: "t3-software-" });
    const executable = path.join(folder, "app.exe");
    yield* fs.writeFileString(executable, "");
    yield* fs.chmod(executable, 0o755);
    const published: string[][] = [];
    const software = yield* SoftwareConnections.make({
      findCommand: (name) => Effect.succeed(state.commands.has(name) ? name : null),
      publish: (items) =>
        Effect.sync(() => {
          published.push(items.filter((item) => item.status === "ready").map((item) => item.name));
        }),
    });
    return yield* body({ software, executable, published });
  }).pipe(
    Effect.scoped,
    Effect.provide(
      Layer.mergeAll(
        ServerConfig.layerTest(process.cwd(), { prefix: "t3-software-state-" }),
        runner(state),
      ).pipe(Layer.provideMerge(NodeServices.layer)),
    ),
  );

it("maps a software name to its catalogue bridge", () => {
  expect(SoftwareConnections.bridgeName("GIMP 2.10")).toBe("gimp");
  expect(SoftwareConnections.bridgeName("obs64")).toBe("obs-studio");
  expect(SoftwareConnections.bridgeName("soffice")).toBe("libreoffice");
  expect(SoftwareConnections.bridgeName("  ")).toBe("");
});

it.effect("installs the bridge, verifies it and remembers the software", () => {
  const state = machine(["cli-hub"]);
  return run(state, ({ software, executable, published }) =>
    Effect.gen(function* () {
      const result = yield* software.connect({ name: "Blender", path: executable });
      expect(result.connected).toBe(true);
      expect(state.ran).toEqual(["cli-hub install blender", "cli-anything-blender --help"]);
      expect(result.snapshot.items.map((item) => item.status)).toEqual(["ready"]);
      expect(result.snapshot.logs[0]).toMatchObject({ level: "success", software: "Blender" });
      expect(published.at(-1)).toEqual(["Blender"]);

      const removed = yield* software.remove(result.snapshot.items[0]!.id);
      expect(removed.items).toEqual([]);
      expect(removed.logs.map((entry) => entry.action)).toEqual(["remove", "connect"]);
    }),
  );
});

it.effect("does not list software whose path is wrong", () => {
  const state = machine(["cli-hub"]);
  return run(state, ({ software, executable }) =>
    Effect.gen(function* () {
      const result = yield* software.connect({ name: "Blender", path: `${executable}.missing` });
      expect(result.connected).toBe(false);
      expect(result.snapshot.items).toEqual([]);
      expect(result.snapshot.logs[0]?.level).toBe("error");
      expect(state.ran).toEqual([]);
    }),
  );
});

it.effect("keeps installed software with the reason its bridge does not work", () => {
  const state = machine([]);
  return run(state, ({ software, executable }) =>
    Effect.gen(function* () {
      const noHub = yield* software.connect({ name: "GIMP", path: executable });
      expect(noHub.explanation).toContain("pip install cli-anything-hub");
      expect(noHub.snapshot.items[0]?.status).toBe("problem");

      const id = noHub.snapshot.items[0]!.id;
      state.commands.add("cli-hub");
      state.installFails = true;
      const failed = yield* software.connect({ id, name: "GIMP", path: executable });
      expect(failed.explanation).toContain("could not install");
      expect(failed.snapshot.items).toHaveLength(1);
      expect(failed.snapshot.logs[0]?.details).toMatchObject({
        command: "cli-hub install gimp",
        exitCode: 1,
        stderr: "boom",
      });

      state.ran.length = 0;
      const tested = yield* software.test(id);
      expect(tested.connected).toBe(false);
      // Testing never installs; it only asks cli-hub what it has.
      expect(state.ran).toEqual(["cli-hub info gimp"]);
    }),
  );
});

it.effect("reports a bridge that fails and a missing dependency", () => {
  const state = machine(["cli-anything-blender", "cli-anything-audacity"]);
  state.helpExitCode = 2;
  return run(state, ({ software, executable }) =>
    Effect.gen(function* () {
      const broken = yield* software.connect({ name: "Blender", path: executable });
      expect(broken.connected).toBe(false);
      expect(broken.snapshot.items[0]?.details.exitCode).toBe(2);
      const noSox = yield* software.connect({ name: "Audacity", path: executable });
      expect(noSox.explanation).toContain('"sox"');
    }),
  );
});

it.effect("runs through cli-hub a bridge it reports installed but that is not found", () => {
  const state = machine(["cli-hub"]);
  state.hubInfo = "  Status:      installed";
  return run(state, ({ software, executable }) =>
    Effect.gen(function* () {
      const result = yield* software.connect({ name: "Blender", path: executable });
      expect(result.connected).toBe(true);
      expect(state.ran.at(-1)).toBe("cli-hub launch blender --help");

      const [entry] = result.snapshot.logs;
      const cleared = yield* software.removeLogs({ entry: entry! });
      expect(cleared.logs).toEqual([]);
      expect(cleared.items).toHaveLength(1);
    }),
  );
});
