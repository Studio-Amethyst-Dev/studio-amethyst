import type { StudioDiskSkill, StudioSkillSource } from "@t3tools/contracts/studio";
import {
  StudioError,
  type StudioSkillGuide,
  type StudioSkillGuideCommand,
} from "@t3tools/contracts/studio";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as Path from "effect/Path";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import * as Schema from "effect/Schema";
import * as NodeOS from "node:os";
import * as NodeZlib from "node:zlib";

import { parseSkillDocument } from "../skills/SkillLibrary.ts";

const MAX_SKILLS = 20;
const MAX_COMMANDS = 30;
/** What one skill may carry, as the library accepts it. */
const MAX_FILES = 64;
const MAX_FILE_BYTES = 500_000;
const MAX_ARCHIVE_BYTES = 20_000_000;

const fail = (detail: string) => new StudioError({ detail });

export type SkillLink =
  | {
      readonly kind: "github";
      readonly repo: string;
      readonly ref: string;
      readonly folder: string;
      /** The one skill asked for, when the link names it. */
      readonly skill: string | null;
    }
  | { readonly kind: "npm"; readonly name: string }
  | { readonly kind: "file"; readonly url: string };

/** Reads a pasted link, or the `npx` command a skill's page gives. Null when it is neither. */
export function parseSkillLink(input: string): SkillLink | null {
  const text = input.trim();
  const command =
    /^npx\s+(?:-y\s+)?skills(?:@\S+)?\s+add\s+(\S+)(?:.*?(?:--skill|-s)[\s=]+(\S+))?/.exec(text);
  if (command) {
    const link = parseSkillLink(command[1]!);
    return link?.kind === "github" && command[2] ? { ...link, skill: command[2] } : link;
  }
  const npx =
    /^(?:npx\s+(?:-y\s+)?|npm\s+(?:i|install)\s+(?:-g\s+)?)(@?[\w.-]+(?:\/[\w.-]+)?)/.exec(text);
  if (npx) return { kind: "npm", name: npx[1]! };
  const github = (repo: string, ref = "HEAD", folder = "", skill: string | null = null) =>
    ({ kind: "github", repo: repo.replace(/\.git$/, ""), ref, folder, skill }) as const;
  if (/^[\w.-]+\/[\w.-]+$/.test(text)) return github(text);
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  const parts = url.pathname.split("/").filter(Boolean);
  if (url.hostname === "skills.sh") {
    return parts.length >= 2
      ? github(`${parts[0]}/${parts[1]}`, "HEAD", "", parts[2] ?? null)
      : null;
  }
  if (url.hostname === "www.npmjs.com" || url.hostname === "npmjs.com") {
    const name = parts.slice(1).join("/");
    return parts[0] === "package" && name ? { kind: "npm", name } : null;
  }
  if (url.hostname === "github.com" && parts.length >= 2) {
    const [owner, repo, mode, ref, ...rest] = parts;
    if (mode === "tree" || mode === "blob") {
      // A link to one of the skill's files stands for its folder.
      const folder = mode === "blob" ? rest.slice(0, -1) : rest;
      return github(`${owner}/${repo}`, ref, folder.join("/"));
    }
    return github(`${owner}/${repo}`);
  }
  return /\.md$/i.test(url.pathname) ? { kind: "file", url: url.href } : null;
}

const fetchBytes = (url: string) =>
  HttpClient.HttpClient.pipe(
    Effect.flatMap((client) => client.get(url, { headers: { "user-agent": "t3-studio" } })),
    Effect.flatMap(HttpClientResponse.filterStatusOk),
    Effect.flatMap((response) => response.arrayBuffer),
    Effect.map((buffer) => Buffer.from(buffer)),
    Effect.timeout("30 seconds"),
    Effect.mapError((cause) => new StudioError({ detail: `Could not download ${url}: ${cause}` })),
  );

const decodeJson = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Unknown));

const fetchJson = (url: string) =>
  fetchBytes(url).pipe(
    Effect.flatMap((bytes) => decodeJson(bytes.toString("utf8"))),
    Effect.map((body) => body as Record<string, any>),
    Effect.mapError((cause) => new StudioError({ detail: `Could not read ${url}: ${cause}` })),
  );

/** The regular files of a gzipped tar, which is what npm ships. */
export function readTarball(bytes: Buffer): ReadonlyArray<{ path: string; content: Buffer }> {
  const tar = NodeZlib.gunzipSync(bytes, { maxOutputLength: MAX_ARCHIVE_BYTES });
  const files: Array<{ path: string; content: Buffer }> = [];
  const field = (start: number, length: number) =>
    tar.toString("utf8", start, start + length).split("\0")[0]!;
  for (let at = 0; at + 512 <= tar.length;) {
    const name = field(at, 100);
    if (name === "") break;
    const size = Number.parseInt(field(at + 124, 12).trim() || "0", 8);
    const prefix = field(at + 345, 155);
    const type = field(at + 156, 1);
    if (type === "" || type === "0") {
      const full = prefix ? `${prefix}/${name}` : name;
      // npm packs everything under one folder.
      files.push({
        path: full.split("/").slice(1).join("/"),
        content: tar.subarray(at + 512, at + 512 + size),
      });
    }
    at += 512 + Math.ceil(size / 512) * 512;
  }
  return files;
}

/** The folders that hold a SKILL.md, narrowed to the one the link asks for. */
export function skillFolders(
  paths: ReadonlyArray<string>,
  folder: string,
  skill: string | null,
): ReadonlyArray<string> {
  const all = paths
    .filter((path) => /(^|\/)SKILL\.md$/.test(path))
    .map((path) => path.slice(0, -"SKILL.md".length).replace(/\/$/, ""))
    .filter((dir) => folder === "" || dir === folder || dir.startsWith(`${folder}/`));
  const named = skill === null ? all : all.filter((dir) => dir.split("/").pop() === skill);
  // A skill kept under another folder name is found by taking them all.
  return (named.length > 0 ? named : all).slice(0, MAX_SKILLS);
}

const gather = Effect.fn("studio.gatherSkills")(function* (
  files: ReadonlyArray<string>,
  folders: ReadonlyArray<string>,
  fallbackName: string,
  read: (path: string) => Effect.Effect<Buffer, StudioError, HttpClient.HttpClient>,
  log: string[],
) {
  const skills: StudioSkillSource["skills"][number][] = [];
  for (const folder of folders) {
    const prefix = folder === "" ? "" : `${folder}/`;
    const inside = files.filter(
      (path) => path.startsWith(prefix) && path !== `${prefix}SKILL.md` && !path.includes("/."),
    );
    const document = (yield* read(`${prefix}SKILL.md`)).toString("utf8");
    const others: Array<{ path: string; contentBase64: string }> = [];
    for (const path of inside.slice(0, MAX_FILES)) {
      const content = yield* read(path);
      if (content.length <= MAX_FILE_BYTES) {
        others.push({ path: path.slice(prefix.length), contentBase64: content.toString("base64") });
      }
    }
    const name = folder.split("/").pop() || fallbackName;
    log.push(`${name}: SKILL.md and ${others.length} more file(s) downloaded.`);
    if (others.length < inside.length) {
      log.push(
        `${name}: ${inside.length - others.length} file(s) left out (too large or too many).`,
      );
    }
    skills.push({ name, document, files: others });
  }
  return skills;
});

/** Downloads what a link points to. Nothing from it is ever run. */
export const resolveSkillLink = Effect.fn("studio.resolveSkillLink")(function* (input: string) {
  const link = parseSkillLink(input);
  if (link === null) {
    return yield* fail(
      "This is not a link the installer reads: give a GitHub, skills.sh or npm link, or an https link to a .md file.",
    );
  }
  const log: string[] = [];
  if (link.kind === "file") {
    const document = (yield* fetchBytes(link.url)).toString("utf8");
    const parts = new URL(link.url).pathname.split("/").filter(Boolean);
    const file = parts.pop()!.replace(/\.md$/i, "");
    const name = /^(skill|readme)$/i.test(file) ? (parts.pop() ?? file) : file;
    log.push(`Downloaded ${link.url}.`);
    return { skills: [{ name, document, files: [] }], log };
  }
  if (link.kind === "npm") {
    const info = yield* fetchJson(`https://registry.npmjs.org/${link.name}/latest`);
    log.push(`Found the npm package ${link.name}@${info.version}.`);
    const bytes = yield* fetchBytes(String(info.dist?.tarball));
    const entries = yield* Effect.try({
      try: () => readTarball(bytes),
      catch: () => fail("The package could not be unpacked."),
    });
    const byPath = new Map(entries.map((entry) => [entry.path, entry.content]));
    const folders = skillFolders([...byPath.keys()], "", null);
    if (folders.length === 0) return yield* fail("This package holds no SKILL.md.");
    const skills = yield* gather(
      [...byPath.keys()],
      folders,
      link.name.split("/").pop()!,
      (path) => Effect.succeed(byPath.get(path)!),
      log,
    );
    return { skills, log };
  }
  const tree = yield* fetchJson(
    `https://api.github.com/repos/${link.repo}/git/trees/${encodeURIComponent(link.ref)}?recursive=1`,
  );
  const files = ((tree.tree ?? []) as ReadonlyArray<{ path: string; type: string }>)
    .filter((entry) => entry.type === "blob")
    .map((entry) => entry.path);
  log.push(`Read ${link.repo}: ${files.length} file(s).`);
  const folders = skillFolders(files, link.folder, link.skill);
  if (folders.length === 0) return yield* fail("No SKILL.md was found at this link.");
  const skills = yield* gather(
    files,
    folders,
    link.repo.split("/")[1]!,
    (path) =>
      fetchBytes(
        `https://raw.githubusercontent.com/${link.repo}/${link.ref}/${path.split("/").map(encodeURIComponent).join("/")}`,
      ),
    log,
  );
  return { skills, log };
});

/** Where agents read skills from on their own. */
const skillRoots = Effect.fn("studio.skillRoots")(function* (projectRoots: ReadonlyArray<string>) {
  const path = yield* Path.Path;
  const home = NodeOS.homedir();
  return [
    path.join(home, ".claude", "skills"),
    path.join(home, ".config", "opencode", "skills"),
    ...projectRoots.map((root) => path.join(root, ".claude", "skills")),
  ];
});

const asError = (cause: unknown) =>
  fail(`The skill folders could not be read or changed: ${cause}`);

/** The skills on disk that the library did not write there. A disabled one keeps its file renamed. */
export const diskSkills = Effect.fn("studio.diskSkills")(function* (
  projectRoots: ReadonlyArray<string>,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const roots = yield* skillRoots(projectRoots);
  yield* fs.makeDirectory(roots[0]!, { recursive: true });
  const skills: StudioDiskSkill[] = [];
  for (const root of roots) {
    if (!(yield* fs.exists(root))) continue;
    for (const name of (yield* fs.readDirectory(root)).toSorted()) {
      const folder = path.join(root, name);
      if (yield* fs.exists(path.join(folder, ".t3-managed"))) continue;
      const main = path.join(folder, "SKILL.md");
      const enabled = yield* fs.exists(main);
      const file = enabled ? main : `${main}.disabled`;
      if (!enabled && !(yield* fs.exists(file))) continue;
      const { description } = parseSkillDocument(name, yield* fs.readFileString(file));
      skills.push({ folder, name, description, enabled });
    }
  }
  return { root: roots[0]!, skills };
}, Effect.mapError(asError));

export const changeDiskSkill = Effect.fn("studio.changeDiskSkill")(function* (
  projectRoots: ReadonlyArray<string>,
  folder: string,
  action: "enable" | "disable" | "remove",
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  // Only a folder this very list holds may be touched.
  const known = (yield* diskSkills(projectRoots)).skills.some((skill) => skill.folder === folder);
  if (!known) return yield* fail("This folder is not one of the listed skills.");
  const main = path.join(folder, "SKILL.md");
  if (action === "remove") {
    yield* fs.remove(folder, { recursive: true }).pipe(Effect.mapError(asError));
  } else {
    const [from, to] =
      action === "enable" ? [`${main}.disabled`, main] : [main, `${main}.disabled`];
    yield* fs.rename(from, to).pipe(Effect.mapError(asError));
  }
  return yield* diskSkills(projectRoots);
});

const COMMAND = String.raw`/[a-zA-Z][\w:-]*(?![\w:/\\.-])`;
const QUOTED_COMMAND = new RegExp("`(" + COMMAND + "[^`]{0,80})`", "g");
const LEADING_COMMAND = new RegExp(
  String.raw`^\s*(?:[-*+|>#]+\s*|\d+\.\s+)?(?:\*\*)?(` +
    COMMAND +
    // oxlint-disable-next-line t3code/no-em-dash-copy -- matches the dashes SKILL.md files use; not product copy
    String.raw`[^|\u2014\u2013:*\x60]{0,60})`,
);
const COMMAND_HEADING = /command|usage|utilisation|invocation/i;

/**
 * The commands a SKILL.md documents. The bare `/name` always comes first; other slash words
 * count only when they carry the skill's name or sit under a commands heading, so that paths
 * and routes written in the instructions are not listed.
 */
export function skillCommands(name: string, document: string): StudioSkillGuideCommand[] {
  const hint = /^argument-hint:[ \t]*["']?(.*?)["']?[ \t]*$/m.exec(document)?.[1];
  const { description, instructions } = parseSkillDocument(name, document);
  const found = new Map<string, string | null>([[`/${name}`, null]]);
  let inSection = false;
  for (const line of instructions.split(/\r?\n/)) {
    const heading = /^#{1,6}\s+(.*)$/.exec(line)?.[1];
    if (heading !== undefined) inSection = COMMAND_HEADING.test(heading);
    const quoted = [...line.matchAll(QUOTED_COMMAND)];
    const leading = quoted.length === 0 ? LEADING_COMMAND.exec(line) : null;
    for (const match of leading ? [leading] : quoted) {
      const command = match[1]!.trim();
      const word = command.slice(1).split(/\s/)[0]!;
      const own = word === name || word.startsWith(`${name}-`) || word.startsWith(`${name}:`);
      if (!own && !inSection) continue;
      const rest = line
        .slice(match.index + match[0].length)
        .replace(/^[\s`*:|—–>)\]-]+/, "")
        .split("|")[0]!
        .replace(/[*`]/g, "")
        .trim();
      // A sentence that only mentions the command starts in the middle, without a separator.
      const described = /^\s*(?:\*\*)?\s*(?:[|:—–]|-\s|->|→)/.test(
        line.slice(match.index + match[0].length),
      );
      if (found.get(command) == null) found.set(command, described && rest ? rest : null);
    }
    if (found.size >= MAX_COMMANDS) break;
  }
  return Array.from(found, ([command, text]) => ({
    command,
    description: text ?? (command === `/${name}` && description ? description : null),
    example:
      command === `/${name}` && hint
        ? `${command} ${hint}`
        : /\s/.test(command) && !/[<>[\]{}|…]/.test(command)
          ? command
          : null,
  }));
}

/** Every enabled skill the agents can read on this machine, the library's own included. */
export const skillGuide = Effect.fn("studio.skillGuide")(function* (
  projectRoots: ReadonlyArray<string>,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const skills = new Map<string, StudioSkillGuide["skills"][number]>();
  for (const root of yield* skillRoots(projectRoots)) {
    if (!(yield* fs.exists(root))) continue;
    for (const name of yield* fs.readDirectory(root)) {
      if (skills.has(name)) continue;
      const file = path.join(root, name, "SKILL.md");
      if (!(yield* fs.exists(file))) continue;
      const document = yield* fs.readFileString(file);
      const parsed = parseSkillDocument(name, document);
      if (!parsed.enabled) continue;
      skills.set(name, {
        name,
        description: parsed.description,
        commands: skillCommands(name, document),
      });
    }
  }
  return { skills: [...skills.values()].toSorted((a, b) => a.name.localeCompare(b.name)) };
}, Effect.mapError(asError));

/** Starts Ollama's server and leaves it running; it exits by itself when one already does. */
export const startOllama = Effect.fn("studio.startOllama")(function* () {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  yield* spawner
    .spawn(
      ChildProcess.make("ollama", ["serve"], {
        detached: true,
        stdin: "ignore",
        stdout: "ignore",
        stderr: "ignore",
      }),
    )
    .pipe(
      Effect.flatMap((handle) => handle.unref),
      Effect.asVoid,
      Effect.scoped,
      Effect.mapError((cause) => fail(`Ollama could not be started. Is it installed? ${cause}`)),
    );
  return {};
});
