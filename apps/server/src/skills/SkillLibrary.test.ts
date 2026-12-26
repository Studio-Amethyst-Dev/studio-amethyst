import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import { ProjectId } from "@t3tools/contracts/baseSchemas";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";

import * as ServerConfig from "../config.ts";
import * as SkillLibrary from "./SkillLibrary.ts";

const project = ProjectId.make("project-1");

const setup = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const home = yield* fs.makeTempDirectoryScoped({ prefix: "t3-skills-home-" });
  const library = yield* SkillLibrary.make(home);
  const config = yield* ServerConfig.ServerConfig;
  return { fs, path, home, library, root: path.join(config.baseDir, "skills") };
});

const layer = ServerConfig.layerTest(process.cwd(), { prefix: "t3-skills-" });
const run = <A, E>(
  effect: Effect.Effect<
    A,
    E,
    FileSystem.FileSystem | Path.Path | ServerConfig.ServerConfig | import("effect/Scope").Scope
  >,
) => effect.pipe(Effect.scoped, Effect.provide(layer.pipe(Layer.provideMerge(NodeServices.layer))));

const turn = (messageText: string) => ({
  projectId: project,
  messageText,
  conversationId: "conversation-1",
  nativeSessionId: "native-1",
  compactions: 0,
  previousDelivered: true,
});

it.effect("installs the built-in skills once and keeps a deleted one deleted", () =>
  run(
    Effect.gen(function* () {
      const { library } = yield* setup;
      expect((yield* library.list).map((skill) => skill.name)).toEqual([
        "blender-3d-studio",
        "cinema-camera-lexicon",
        "cli-anything",
        "threejs-webgl-studio",
      ]);
      yield* library.remove("cli-anything", null);
      expect((yield* library.list).map((skill) => skill.name)).not.toContain("cli-anything");
    }),
  ),
);

it.effect("copies enabled skills to agents and never touches the user's own", () =>
  run(
    Effect.gen(function* () {
      const { fs, path, home, library } = yield* setup;
      const claude = path.join(home, ".claude", "skills");
      yield* fs.makeDirectory(path.join(claude, "cli-anything"), { recursive: true });
      yield* fs.writeFileString(path.join(claude, "cli-anything", "SKILL.md"), "mine");
      yield* fs.makeDirectory(path.join(home, ".codex"), { recursive: true });
      yield* fs.writeFileString(path.join(home, ".codex", "AGENTS.md"), "My rules.\n");

      yield* library.sync(new Map());
      expect(yield* fs.readFileString(path.join(claude, "cli-anything", "SKILL.md"))).toBe("mine");
      expect(yield* fs.exists(path.join(claude, "blender-3d-studio", "SKILL.md"))).toBe(true);
      const agents = yield* fs.readFileString(path.join(home, ".codex", "AGENTS.md"));
      expect(agents.startsWith("My rules.")).toBe(true);
      expect(agents).toContain("blender-3d-studio");
      expect(yield* fs.exists(path.join(home, ".gemini"))).toBe(false);

      const blender = (yield* library.list).find((skill) => skill.name === "blender-3d-studio")!;
      yield* library.save({ ...blender, enabled: false }, null);
      expect(yield* fs.exists(path.join(claude, "blender-3d-studio"))).toBe(false);
    }),
  ),
);

it.effect("sends skills once per conversation, again after a change, and on /name", () =>
  run(
    Effect.gen(function* () {
      const { library } = yield* setup;
      expect(yield* library.contextFor(turn("hello"))).toContain("## blender-3d-studio");
      expect(yield* library.contextFor(turn("and then"))).toBe("");

      const asked = yield* library.contextFor(turn("/cli-anything open the editor"));
      expect(asked).toContain("## cli-anything");
      expect(asked).not.toContain("## blender-3d-studio");

      expect(yield* library.contextFor({ ...turn("after compaction"), compactions: 1 })).toContain(
        "## blender-3d-studio",
      );
      yield* library.save(
        { name: "mine", description: "d", instructions: "Do it.", enabled: true },
        null,
      );
      expect(yield* library.contextFor({ ...turn("new skill"), compactions: 1 })).toContain(
        "## mine",
      );
    }),
  ),
);

it.effect("keeps a project's skill to that project", () =>
  run(
    Effect.gen(function* () {
      const { library } = yield* setup;
      yield* library.save(
        {
          name: "local-rule",
          description: "d",
          instructions: "Only here.",
          enabled: true,
          projectId: project,
        },
        null,
      );
      expect(yield* library.contextFor(turn("hi"))).toContain("## local-rule");
      expect(
        yield* library.contextFor({
          ...turn("hi"),
          projectId: ProjectId.make("project-2"),
          conversationId: "conversation-2",
        }),
      ).not.toContain("## local-rule");
    }),
  ),
);

it.effect("refuses an imported file that would leave the skill folder", () =>
  run(
    Effect.gen(function* () {
      const { fs, path, library, root } = yield* setup;
      const failed = yield* library
        .save(
          {
            name: "escape",
            description: "",
            instructions: "x",
            enabled: true,
            files: [{ path: "../../escaped.txt", contentBase64: "eA==" }],
          },
          null,
        )
        .pipe(Effect.flip);
      expect(failed._tag).toBe("LibrarySkillError");
      expect(yield* fs.exists(path.join(root, "..", "escaped.txt"))).toBe(false);
    }),
  ),
);

it.effect("gives a project's instructions to its conversations once, and takes them back", () =>
  run(
    Effect.gen(function* () {
      const { library } = yield* setup;
      yield* library.saveProjectContext(project, {
        instructions: "Answer in French.",
        documents: ["docs/spec.md"],
      });
      const first = yield* library.contextFor(turn("hello"));
      expect(first).toContain("Answer in French.");
      expect(first).toContain("- docs/spec.md");
      expect(yield* library.contextFor(turn("and then"))).toBe("");
      expect(
        yield* library.contextFor({
          ...turn("elsewhere"),
          projectId: ProjectId.make("project-2"),
          conversationId: "conversation-2",
        }),
      ).not.toContain("Answer in French.");

      yield* library.saveProjectContext(project, { instructions: "", documents: [] });
      expect(yield* library.contextFor(turn("now"))).toContain("instructions were removed");
    }),
  ),
);

it.effect("copies an added document into its own folder and deletes it with its entry", () =>
  run(
    Effect.gen(function* () {
      const { fs, path, library } = yield* setup;
      const saved = yield* library.saveProjectContext(
        project,
        { instructions: "", documents: ["docs/spec.md"] },
        [{ name: "../../abc.txt", contentBase64: "eA==" }],
      );
      const added = saved.documents[1]!;
      expect(path.basename(added)).toBe("abc.txt");
      expect(saved.addedAt?.[added]).toBeDefined();
      expect(yield* fs.readFileString(added)).toBe("x");
      yield* library.saveProjectContext(project, { instructions: "", documents: ["docs/spec.md"] });
      expect(yield* fs.exists(added)).toBe(false);
    }),
  ),
);

it.effect("reinstalls a skill missing from an agent's folder", () =>
  run(
    Effect.gen(function* () {
      const { fs, path, home, library } = yield* setup;
      const name = "cli-anything";
      expect((yield* library.checkSkill(name, false, new Map())).folders[0]?.present).toBe(false);
      yield* library.remove(name, null);
      const repaired = yield* library.checkSkill(name, true, new Map());
      expect(repaired.folders.map((folder) => folder.present)).toEqual([true, true]);
      expect(yield* fs.exists(path.join(home, ".claude", "skills", name, "SKILL.md"))).toBe(true);
    }),
  ),
);
