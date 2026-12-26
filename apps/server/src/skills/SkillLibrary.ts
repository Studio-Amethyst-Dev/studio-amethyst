import type { ProjectId } from "@t3tools/contracts/baseSchemas";
import {
  type LibrarySkill,
  LibrarySkillError,
  type LibrarySkillSaveInput,
  LibrarySkillName,
} from "@t3tools/contracts/skills";
import {
  StudioProjectContext,
  type StudioProjectContextSaveInput,
  type StudioSkillCheck,
} from "@t3tools/contracts/studio";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";
import * as NodeOS from "node:os";
import { parse as parseYaml } from "yaml";

import * as ServerConfig from "../config.ts";
import { BUILTIN_SKILLS } from "./builtinSkills.ts";

/** A folder we wrote into an agent's skills. Folders without it are the user's and stay untouched. */
const MANAGED_MARK = ".t3-managed";
const BLOCK_START = "<!-- t3code:skills:start -->";
const BLOCK_END = "<!-- t3code:skills:end -->";
/** Past this, further skills are named with their file instead of being sent whole. */
const CONTEXT_MAX_CHARS = 32_000;

const isSkillName = Schema.is(LibrarySkillName);
const ProjectContextJson = Schema.fromJsonString(StudioProjectContext);
const decodeProjectContext = Schema.decodeUnknownOption(ProjectContextJson);
const encodeProjectContext = Schema.encodeSync(ProjectContextJson);
const NO_PROJECT_CONTEXT: StudioProjectContext = { instructions: "", documents: [] };

/** The block a conversation is given about its project, or "" when the project has nothing set. */
export function projectContextBlock(
  { instructions, documents, threadInstructions }: StudioProjectContext,
  threadId?: string,
) {
  const own = (threadId === undefined ? "" : (threadInstructions?.[threadId] ?? "")).trim();
  const parts = [
    ...(instructions.trim() === "" ? [] : [instructions.trim()]),
    ...(documents.length === 0
      ? []
      : [
          [
            "Reference documents of this project, relative to its folder unless the path is absolute. Read the relevant ones before answering:",
            ...documents.map((file) => `- ${file}`),
          ].join("\n"),
        ]),
    ...(own === ""
      ? []
      : [
          `Instructions for this discussion only. Where they differ from the project's, follow these.\n${own}`,
        ]),
  ];
  return parts.length === 0
    ? ""
    : [
        "<project_instructions>",
        "Set by the user for every discussion of this project.",
        ...parts,
        "</project_instructions>",
      ].join("\n\n");
}

export function parseSkillDocument(name: string, document: string): LibrarySkill {
  const match = /^﻿?---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(document);
  let meta: Record<string, unknown> = {};
  if (match) {
    try {
      meta = (parseYaml(match[1]!) as Record<string, unknown> | null) ?? {};
    } catch {
      // A broken header still leaves usable instructions.
    }
  }
  return {
    name,
    description: typeof meta["description"] === "string" ? meta["description"].trim() : "",
    instructions: (match ? match[2]! : document).trim(),
    enabled: meta["enabled"] !== false,
    ...(typeof meta["project"] === "string" ? { projectId: meta["project"] as ProjectId } : {}),
  };
}

export function renderSkillDocument(skill: LibrarySkill): string {
  // JSON strings are valid YAML, so any description survives.
  return [
    "---",
    `name: ${skill.name}`,
    `description: ${JSON.stringify(skill.description)}`,
    `enabled: ${skill.enabled}`,
    ...(skill.projectId === undefined ? [] : [`project: ${JSON.stringify(skill.projectId)}`]),
    "---",
    "",
    skill.instructions,
    "",
  ].join("\n");
}

/** The skills a `/name` in the message asks for. */
export function mentionedSkills(text: string, skills: ReadonlyArray<LibrarySkill>) {
  return skills.filter((skill) =>
    new RegExp(`(^|\\s)/${skill.name}(?=$|\\s|[.,;:!?)])`).test(text),
  );
}

/** Replaces the block we own in an instructions file and leaves the rest as it was. */
export function withSkillBlock(existing: string, block: string | null): string {
  const start = existing.indexOf(BLOCK_START);
  const end = existing.indexOf(BLOCK_END);
  const around =
    start >= 0 && end > start
      ? [existing.slice(0, start), existing.slice(end + BLOCK_END.length)]
      : [existing, ""];
  const before = around[0]!.trimEnd();
  const after = around[1]!.trim();
  const next = [before, block === null ? "" : `${BLOCK_START}\n${block}\n${BLOCK_END}`, after]
    .filter((part) => part !== "")
    .join("\n\n");
  return next === "" ? "" : `${next}\n`;
}

/** What a save replaces; what is left out stays as it was. */
export type ProjectContextChanges = {
  readonly [Key in "instructions" | "documents" | "addedAt"]?:
    | StudioProjectContext[Key]
    | undefined;
} & { readonly thread?: StudioProjectContextSaveInput["thread"] };

export interface SkillContextInput {
  readonly projectId: ProjectId;
  readonly threadId?: string;
  readonly messageText: string;
  /** The provider conversation the prompt goes to. */
  readonly conversationId: string;
  readonly nativeSessionId: string | null;
  /** Grows when the conversation was compacted, which can drop what was sent. */
  readonly compactions: number;
  /** False after a turn that may not have reached the agent. */
  readonly previousDelivered: boolean;
}

export class SkillLibrary extends Context.Service<
  SkillLibrary,
  {
    readonly list: Effect.Effect<ReadonlyArray<LibrarySkill>, LibrarySkillError>;
    readonly save: (
      input: LibrarySkillSaveInput,
      projectRoot: string | null,
    ) => Effect.Effect<ReadonlyArray<LibrarySkill>, LibrarySkillError>;
    readonly remove: (
      name: string,
      projectRoot: string | null,
    ) => Effect.Effect<ReadonlyArray<LibrarySkill>, LibrarySkillError>;
    /** Copies enabled skills into the folders agents read on their own. */
    readonly sync: (
      projectRoots: ReadonlyMap<ProjectId, string>,
    ) => Effect.Effect<void, LibrarySkillError>;
    readonly projectContext: (
      projectId: ProjectId,
    ) => Effect.Effect<StudioProjectContext, LibrarySkillError>;
    readonly saveProjectContext: (
      projectId: ProjectId,
      changes: ProjectContextChanges,
      files?: StudioProjectContextSaveInput["files"],
    ) => Effect.Effect<StudioProjectContext, LibrarySkillError>;
    /** Where a skill stands in the agents' folders, after writing it again when asked. */
    readonly checkSkill: (
      name: string,
      repair: boolean,
      projectRoots: ReadonlyMap<ProjectId, string>,
    ) => Effect.Effect<StudioSkillCheck, LibrarySkillError>;
    /** Text to put ahead of a prompt, or "" when the conversation already has it. */
    readonly contextFor: (input: SkillContextInput) => Effect.Effect<string, LibrarySkillError>;
  }
>()("t3/skills/SkillLibrary") {}

export const make = Effect.fn("SkillLibrary.make")(function* (homeDirectory: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const { baseDir } = yield* ServerConfig.ServerConfig;
  const root = path.join(baseDir, "skills");
  const lock = yield* Semaphore.make(1);
  const delivered = new Map<
    string,
    { signature: string; nativeSessionId: string | null; hadProject: boolean }
  >();
  const contextFile = (projectId: ProjectId) =>
    path.join(baseDir, "project-context", `${encodeURIComponent(projectId)}.json`);

  const failing =
    (operation: string) =>
    <A, E, R>(effect: Effect.Effect<A, E, R>) =>
      effect.pipe(Effect.mapError((cause) => new LibrarySkillError({ operation, cause })));

  const readText = (file: string) =>
    fs
      .exists(file)
      .pipe(Effect.flatMap((exists) => (exists ? fs.readFileString(file) : Effect.succeed(""))));

  const writeSkill = Effect.fn("SkillLibrary.writeSkill")(function* (skill: LibrarySkill) {
    yield* fs.makeDirectory(path.join(root, skill.name), { recursive: true });
    yield* fs.writeFileString(path.join(root, skill.name, "SKILL.md"), renderSkillDocument(skill));
  });

  const seed = Effect.gen(function* () {
    const marker = path.join(root, ".builtins-installed");
    if (yield* fs.exists(marker)) return;
    yield* fs.makeDirectory(root, { recursive: true });
    for (const skill of BUILTIN_SKILLS) {
      if (!(yield* fs.exists(path.join(root, skill.name)))) yield* writeSkill(skill);
    }
    yield* fs.writeFileString(marker, "");
  });

  const readAll = Effect.gen(function* () {
    yield* seed;
    const skills: LibrarySkill[] = [];
    for (const name of (yield* fs.readDirectory(root)).toSorted()) {
      if (!isSkillName(name)) continue;
      const document = yield* readText(path.join(root, name, "SKILL.md"));
      if (document !== "") skills.push(parseSkillDocument(name, document));
    }
    return skills;
  });
  const list = lock.withPermits(1)(readAll).pipe(failing("read its skills"));

  const syncFolder = Effect.fn("SkillLibrary.syncFolder")(function* (
    target: string,
    wanted: ReadonlyArray<LibrarySkill>,
  ) {
    const names = new Set(wanted.map((skill) => skill.name));
    if (yield* fs.exists(target)) {
      for (const name of yield* fs.readDirectory(target)) {
        const folder = path.join(target, name);
        if (!names.has(name) && (yield* fs.exists(path.join(folder, MANAGED_MARK)))) {
          yield* fs.remove(folder, { recursive: true });
        }
      }
    }
    for (const skill of wanted) {
      const folder = path.join(target, skill.name);
      const exists = yield* fs.exists(folder);
      if (exists && !(yield* fs.exists(path.join(folder, MANAGED_MARK)))) continue;
      if (exists) yield* fs.remove(folder, { recursive: true });
      yield* fs.makeDirectory(target, { recursive: true });
      yield* fs.copy(path.join(root, skill.name), folder);
      yield* fs.writeFileString(path.join(folder, MANAGED_MARK), "");
    }
  });

  const syncInstructions = Effect.fn("SkillLibrary.syncInstructions")(function* (
    file: string,
    wanted: ReadonlyArray<LibrarySkill>,
  ) {
    const existing = yield* readText(file);
    const block =
      wanted.length === 0
        ? null
        : [
            "## Skills",
            "",
            "Read a skill's file and follow it when the task matches.",
            "",
            ...wanted.map(
              (skill) =>
                `- ${skill.name}: ${skill.description} (${path.join(root, skill.name, "SKILL.md")})`,
            ),
          ].join("\n");
    if (block === null && !existing.includes(BLOCK_START)) return;
    const next = withSkillBlock(existing, block);
    if (next !== existing) yield* fs.writeFileString(file, next);
  });

  const syncAll = Effect.fn("SkillLibrary.syncAll")(function* (
    projectRoots: ReadonlyMap<ProjectId, string>,
  ) {
    const enabled = (yield* readAll).filter((skill) => skill.enabled);
    const global = enabled.filter((skill) => skill.projectId === undefined);
    yield* syncFolder(path.join(homeDirectory, ".claude", "skills"), global);
    yield* syncFolder(path.join(homeDirectory, ".config", "opencode", "skills"), global);
    for (const [folder, file] of [
      [".codex", "AGENTS.md"],
      [".gemini", "GEMINI.md"],
    ] as const) {
      // Only for agents that are set up here; their folder is not ours to create.
      if (yield* fs.exists(path.join(homeDirectory, folder))) {
        yield* syncInstructions(path.join(homeDirectory, folder, file), global);
      }
    }
    for (const [projectId, projectRoot] of projectRoots) {
      const own = enabled.filter((skill) => skill.projectId === projectId);
      if (!(yield* fs.exists(projectRoot))) continue;
      yield* syncFolder(path.join(projectRoot, ".claude", "skills"), own);
      yield* syncFolder(path.join(projectRoot, ".opencode", "skills"), own);
      yield* syncInstructions(path.join(projectRoot, "AGENTS.md"), own);
      yield* syncInstructions(path.join(projectRoot, "GEMINI.md"), own);
    }
  });

  const rootsFor = (projectId: ProjectId | undefined, projectRoot: string | null) =>
    new Map(projectId !== undefined && projectRoot !== null ? [[projectId, projectRoot]] : []);

  const save = Effect.fn("SkillLibrary.save")(function* (
    input: LibrarySkillSaveInput,
    projectRoot: string | null,
  ) {
    const { files, ...skill } = input;
    yield* seed;
    const folder = path.join(root, skill.name);
    for (const file of files ?? []) {
      const target = path.resolve(folder, file.path);
      const relative = path.relative(folder, target);
      // An imported folder never writes outside its own skill.
      if (relative.startsWith("..") || path.isAbsolute(relative)) {
        return yield* new LibrarySkillError({ operation: "accept a file path" });
      }
      yield* fs.makeDirectory(path.dirname(target), { recursive: true });
      yield* fs.writeFile(target, Buffer.from(file.contentBase64, "base64"));
    }
    yield* writeSkill(skill);
    yield* syncAll(rootsFor(skill.projectId, projectRoot));
    return yield* readAll;
  });

  const remove = Effect.fn("SkillLibrary.remove")(function* (
    name: string,
    projectRoot: string | null,
  ) {
    const current = (yield* readAll).find((skill) => skill.name === name);
    if (current === undefined) return yield* readAll;
    yield* fs.remove(path.join(root, name), { recursive: true });
    yield* syncAll(rootsFor(current.projectId, projectRoot));
    return yield* readAll;
  });

  const readProjectContext = Effect.fn("SkillLibrary.readProjectContext")(function* (
    projectId: ProjectId,
  ) {
    const saved = yield* readText(contextFile(projectId));
    return Option.getOrElse(decodeProjectContext(saved), () => NO_PROJECT_CONTEXT);
  });

  const contextFor = Effect.fn("SkillLibrary.contextFor")(function* (input: SkillContextInput) {
    const applicable = (yield* readAll).filter(
      (skill) => skill.projectId === undefined || skill.projectId === input.projectId,
    );
    const enabled = applicable.filter((skill) => skill.enabled);
    // Asking for a skill by name applies it even while it is switched off.
    const asked = mentionedSkills(input.messageText, applicable);
    const project = projectContextBlock(yield* readProjectContext(input.projectId), input.threadId);
    const signature = [input.compactions, project, ...enabled.map(renderSkillDocument)].join(" ");
    const sent = delivered.get(input.conversationId);
    const known =
      input.previousDelivered &&
      sent?.signature === signature &&
      (sent.nativeSessionId === null || sent.nativeSessionId === input.nativeSessionId);
    delivered.set(input.conversationId, {
      signature,
      nativeSessionId: input.nativeSessionId,
      hadProject: project !== "",
    });
    const projectPart = known
      ? ""
      : project === "" && sent?.hadProject
        ? "<project_instructions>\nThe project's instructions were removed. Disregard the earlier ones.\n</project_instructions>"
        : project;
    const withProject = (block: string) =>
      [projectPart, block].filter((part) => part !== "").join("\n\n");
    const skills = known ? asked : [...new Set([...asked, ...enabled])];
    if (skills.length === 0) {
      // Telling the agent that earlier skills no longer apply.
      return withProject(
        sent !== undefined && !known && enabled.length === 0
          ? "<t3_skills>\nNo skills are enabled any more. Disregard the ones listed earlier.\n</t3_skills>"
          : "",
      );
    }
    let size = 0;
    const sections = skills.map((skill) => {
      size += skill.instructions.length;
      return size <= CONTEXT_MAX_CHARS
        ? `## ${skill.name}\n${skill.description}\n\n${skill.instructions}`
        : `## ${skill.name}\n${skill.description}\nRead ${path.join(root, skill.name, "SKILL.md")} before using it.`;
    });
    return withProject(
      [
        "<t3_skills>",
        "Skills the user enabled. Follow one when the task matches its description, or when the message names it as /name.",
        "",
        sections.join("\n\n"),
        "</t3_skills>",
      ].join("\n"),
    );
  });

  const checkSkill = Effect.fn("SkillLibrary.checkSkill")(function* (
    name: string,
    repair: boolean,
    projectRoots: ReadonlyMap<ProjectId, string>,
  ) {
    let skill = (yield* readAll).find((entry) => entry.name === name);
    if (repair) {
      // A deleted skill that ships with the app can be written again.
      const builtin = BUILTIN_SKILLS.find((entry) => entry.name === name);
      if (skill === undefined && builtin !== undefined) {
        yield* writeSkill(builtin);
        skill = builtin;
      }
      if (skill !== undefined) yield* syncAll(projectRoots);
    }
    const projectRoot =
      skill?.projectId === undefined ? undefined : projectRoots.get(skill.projectId);
    const targets = !isSkillName(name)
      ? []
      : projectRoot === undefined
        ? [
            path.join(homeDirectory, ".claude", "skills"),
            path.join(homeDirectory, ".config", "opencode", "skills"),
          ]
        : [
            path.join(projectRoot, ".claude", "skills"),
            path.join(projectRoot, ".opencode", "skills"),
          ];
    const folders: Array<{ path: string; present: boolean }> = [];
    for (const target of targets) {
      const file = path.join(target, name, "SKILL.md");
      folders.push({ path: file, present: yield* fs.exists(file) });
    }
    return { inLibrary: skill !== undefined, enabled: skill?.enabled === true, folders };
  });

  const locked =
    (operation: string) =>
    <A, E, R>(effect: Effect.Effect<A, E, R>) =>
      lock.withPermits(1)(effect).pipe(failing(operation));
  const saveLocked = Effect.fn("SkillLibrary.saveLocked")(
    (input: LibrarySkillSaveInput, projectRoot: string | null) => save(input, projectRoot),
    locked("save the skill"),
  );
  const removeLocked = Effect.fn("SkillLibrary.removeLocked")(
    (name: string, projectRoot: string | null) => remove(name, projectRoot),
    locked("delete the skill"),
  );
  const syncLocked = Effect.fn("SkillLibrary.syncLocked")(
    (projectRoots: ReadonlyMap<ProjectId, string>) => syncAll(projectRoots),
    locked("copy skills to the agents"),
  );
  const contextLocked = Effect.fn("SkillLibrary.contextLocked")(
    (input: SkillContextInput) => contextFor(input),
    locked("prepare skills for the prompt"),
  );

  const projectContext = Effect.fn("SkillLibrary.projectContext")(
    (projectId: ProjectId) => readProjectContext(projectId),
    locked("read the project instructions"),
  );
  const writeProjectContext = Effect.fn("SkillLibrary.writeProjectContext")(function* (
    projectId: ProjectId,
    changes: ProjectContextChanges,
    files: StudioProjectContextSaveInput["files"],
  ) {
    const folder = path.join(baseDir, "project-documents", encodeURIComponent(projectId));
    const previous = yield* readProjectContext(projectId);
    const documents = [...(changes.documents ?? previous.documents)];
    const addedAt = { ...previous.addedAt, ...changes.addedAt };
    const threadInstructions = { ...previous.threadInstructions };
    if (changes.thread) {
      const { threadId, instructions } = changes.thread;
      if (instructions.trim() === "") delete threadInstructions[threadId];
      else threadInstructions[threadId] = instructions;
    }
    const now = DateTime.formatIso(yield* DateTime.now);
    for (const file of files ?? []) {
      // Only the last part of the name, so a file never lands outside its folder.
      const name = (file.name.split(/[\\/]/).pop() ?? "").replace(/[<>:"|?*\u0000-\u001f]/g, "_");
      if (name === "" || name === "." || name === "..") continue;
      yield* fs.makeDirectory(folder, { recursive: true });
      const target = path.join(folder, name);
      yield* fs.writeFile(target, Buffer.from(file.contentBase64, "base64"));
      if (!documents.includes(target)) documents.push(target);
      addedAt[target] = now;
    }
    for (const removed of previous.documents) {
      // The copy goes with its entry; a file of the project is never deleted.
      if (!documents.includes(removed) && path.dirname(removed) === folder) {
        yield* fs.remove(removed, { force: true });
      }
    }
    const saved: StudioProjectContext = {
      instructions: changes.instructions ?? previous.instructions,
      threadInstructions,
      documents: documents.slice(0, 50),
      addedAt: Object.fromEntries(
        Object.entries(addedAt).filter(([file]) => documents.includes(file)),
      ),
    };
    yield* fs.makeDirectory(path.dirname(contextFile(projectId)), { recursive: true });
    yield* fs.writeFileString(contextFile(projectId), encodeProjectContext(saved));
    return saved;
  });
  const saveProjectContext = Effect.fn("SkillLibrary.saveProjectContext")(
    (
      projectId: ProjectId,
      changes: ProjectContextChanges,
      files?: StudioProjectContextSaveInput["files"],
    ) => writeProjectContext(projectId, changes, files),
    locked("save the project instructions"),
  );
  const checkSkillLocked = Effect.fn("SkillLibrary.checkSkillLocked")(
    (name: string, repair: boolean, projectRoots: ReadonlyMap<ProjectId, string>) =>
      checkSkill(name, repair, projectRoots),
    locked("check the skill"),
  );

  return SkillLibrary.of({
    projectContext,
    saveProjectContext,
    checkSkill: checkSkillLocked,
    list,
    save: saveLocked,
    remove: removeLocked,
    sync: syncLocked,
    contextFor: contextLocked,
  });
});

export const layer = Layer.effect(SkillLibrary, make(NodeOS.homedir()));
