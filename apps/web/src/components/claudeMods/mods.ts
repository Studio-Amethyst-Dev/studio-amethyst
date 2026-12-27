import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { useSyncExternalStore } from "react";

export const MODS_KEY = "t3code:studio-mods:v1";
export const MAX_MOD_BYTES = 300_000;
export const MOD_EXTENSION = ".amethystmod";

const Text = (max: number) => Schema.String.check(Schema.isMaxLength(max));
const Name = Schema.String.check(Schema.isPattern(/^[a-z0-9][a-z0-9-]{0,31}$/));

export const Mod = Schema.Struct({
  format: Schema.Literal("amethystmod"),
  schemaVersion: Schema.Number,
  id: Name,
  name: Text(80).check(Schema.isMinLength(1)),
  version: Text(32),
  author: Text(80),
  description: Schema.optional(Text(1_000)),
  css: Schema.optional(Text(100_000)),
  panel: Schema.optional(Schema.Struct({ title: Text(40), body: Text(100_000) })),
  commands: Schema.optional(Schema.Array(Schema.Struct({ name: Name, prompt: Text(20_000) }))),
  skills: Schema.optional(
    Schema.Array(Schema.Struct({ name: Name, description: Text(300), instructions: Text(50_000) })),
  ),
  systemPrompt: Schema.optional(Text(20_000)),
});
export type Mod = typeof Mod.Type;

export interface InstalledMod {
  readonly mod: Mod;
  readonly enabled: boolean;
}

/** Commands the app or a provider already answers to; a mod may not take them over. */
const RESERVED = new Set(
  "model my-skills wrapped secret side clear fork compact plan default goal usage".split(" "),
);

export type ModProblem = "invalid" | "tooLarge" | "remoteStyle" | "reserved";

const Json = Schema.fromJsonString(Schema.Unknown);
const decodeJson = Schema.decodeUnknownOption(Json);
const encodeJson = Schema.encodeSync(Json);
const decodeMod = Schema.decodeUnknownOption(Mod);
const Entry = Schema.Struct({ mod: Mod, enabled: Schema.Boolean });
const decodeEntry = Schema.decodeUnknownOption(Entry);
const Stored = Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown));
const decodeStored = Schema.decodeUnknownOption(Stored);

/** A mod's styles may not fetch anything: that would tell a stranger when the app is open. */
const fetchesRemotely = (css: string) =>
  /@import|\\|(?:url|image-set|src)\(\s*(?!['"]?(?:data:|#))/i.test(css);

export function checkMod(mod: Mod): ModProblem | null {
  if (mod.css && fetchesRemotely(mod.css)) return "remoteStyle";
  const names = [...(mod.commands ?? []), ...(mod.skills ?? [])].map((entry) => entry.name);
  return names.some((name) => RESERVED.has(name)) ? "reserved" : null;
}

export function parseModFile(text: string): { mod: Mod } | { problem: ModProblem } {
  if (text.length > MAX_MOD_BYTES) return { problem: "tooLarge" };
  const mod = Option.getOrUndefined(Option.flatMap(decodeJson(text), decodeMod));
  if (!mod) return { problem: "invalid" };
  const problem = checkMod(mod);
  return problem ? { problem } : { mod };
}

export const modFile = (mod: Mod) => `${encodeJson(mod)}\n`;

export const modId = (name: string) =>
  name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32) || "mod";

/** The raw entries: one this build cannot read is kept as it is, never dropped on a write. */
function rawMods(raw: string | null): Record<string, unknown> {
  return raw === null ? {} : { ...Option.getOrElse(decodeStored(raw), () => ({})) };
}

export function parseMods(raw: string | null): ReadonlyArray<InstalledMod> {
  return Object.values(rawMods(raw))
    .flatMap((value) => Option.toArray(decodeEntry(value)))
    .toSorted((left, right) => left.mod.name.localeCompare(right.mod.name));
}

function stored(): string | null {
  try {
    return window.localStorage.getItem(MODS_KEY);
  } catch {
    return null;
  }
}

const listeners = new Set<() => void>();
let cached: { raw: string | null; value: ReadonlyArray<InstalledMod> } | null = null;

export function readMods(): ReadonlyArray<InstalledMod> {
  const raw = stored();
  if (cached === null || cached.raw !== raw) cached = { raw, value: parseMods(raw) };
  return cached.value;
}

function change(edit: (mods: Record<string, unknown>) => void): boolean {
  const mods = rawMods(stored());
  edit(mods);
  try {
    window.localStorage.setItem(MODS_KEY, JSON.stringify(mods));
  } catch {
    return false;
  }
  for (const listener of listeners) listener();
  return true;
}

export const saveMod = (mod: Mod, enabled: boolean) =>
  change((mods) => {
    mods[mod.id] = { mod, enabled };
  });

export const removeMod = (id: string) =>
  change((mods) => {
    delete mods[id];
  });

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

const NONE: ReadonlyArray<InstalledMod> = [];
export const useMods = () => useSyncExternalStore(subscribe, readMods, () => NONE);
export const useTestedModIds = () =>
  useSyncExternalStore(
    subscribe,
    () => testedIds,
    () => NOT_TESTED,
  );

const enabledOf = (mods: ReadonlyArray<InstalledMod>) =>
  mods.filter((entry) => entry.enabled).map((entry) => entry.mod);

/** The mods this session runs: fixed at launch, so a change takes effect on relaunch. */
let launched: ReadonlyArray<Mod> | null = null;
const atLaunch = () => (launched ??= enabledOf(readMods()));

/** Mods being tried live, over the launch set, until the test is stopped or the app restarts. */
const tested = new Map<string, Mod>();
const NOT_TESTED: ReadonlyArray<string> = [];
/** A new array on each change, so that what shows a live test draws again. */
let testedIds = NOT_TESTED;
export const runningMods = (): ReadonlyArray<Mod> =>
  tested.size === 0
    ? atLaunch()
    : [...atLaunch().filter((mod) => !tested.has(mod.id)), ...tested.values()];

export function setTestedMod(id: string, mod: Mod | null): void {
  if (mod === null) tested.delete(id);
  else tested.set(id, mod);
  testedIds = [...tested.keys()];
  startMods();
  for (const listener of listeners) listener();
}

export const needsRelaunch = (mods: ReadonlyArray<InstalledMod>) =>
  encodeJson(enabledOf(mods)) !== encodeJson(atLaunch());

/** `/command words` of a mod becomes its prompt; any other text is returned as it is. */
export function expandModCommand(text: string, mods: ReadonlyArray<Mod>): string {
  const match = /^\s*\/([a-z0-9-]+)(?:\s+([\s\S]*))?$/.exec(text);
  if (!match) return text;
  const [, name, rest = ""] = match;
  const input = rest.trim();
  for (const mod of mods) {
    const prompt =
      mod.commands?.find((entry) => entry.name === name)?.prompt ??
      mod.skills?.find((entry) => entry.name === name)?.instructions;
    if (prompt === undefined) continue;
    if (prompt.includes("{{input}}")) return prompt.replaceAll("{{input}}", () => input);
    return input ? `${prompt}\n\n${input}` : prompt;
  }
  return text;
}

/** The mods' instructions, sent once at the head of a discussion's first message. */
export function modPreamble(mods: ReadonlyArray<Mod>): string {
  const parts = mods.flatMap((mod) =>
    mod.systemPrompt?.trim() ? [`[${mod.name}]\n${mod.systemPrompt.trim()}`] : [],
  );
  return parts.length === 0
    ? ""
    : `<mod-instructions>\n${parts.join("\n\n")}\n</mod-instructions>\n\n`;
}

export const modCommands = (mods: ReadonlyArray<Mod>) =>
  mods.flatMap((mod) => [
    ...(mod.commands ?? []).map((entry) => ({ name: entry.name, description: mod.name })),
    ...(mod.skills ?? []).map((entry) => ({ name: entry.name, description: entry.description })),
  ]);

/** A GitHub page or raw link to the file itself, or null when it is not one of GitHub's. */
export function githubRawUrl(link: string): string | null {
  let url: URL;
  try {
    url = new URL(link.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  if (url.host === "raw.githubusercontent.com" || url.host === "gist.githubusercontent.com") {
    return url.href;
  }
  if (url.host !== "github.com") return null;
  const [owner, repo, kind, ...path] = url.pathname.split("/").filter(Boolean);
  if (!owner || !repo) return null;
  const raw = `https://raw.githubusercontent.com/${owner}/${repo.replace(/\.git$/, "")}`;
  if (kind === undefined) return `${raw}/HEAD/mod${MOD_EXTENSION}`;
  return kind === "blob" && path.length > 1 ? `${raw}/${path.join("/")}` : null;
}

/** Puts the running mods' styles on the page. */
export function startMods(): void {
  if (typeof document === "undefined") return;
  document.querySelector("style[data-studio-mods]")?.remove();
  const css = runningMods()
    .flatMap((mod) => (mod.css ? [mod.css] : []))
    .join("\n");
  if (!css) return;
  const style = document.createElement("style");
  style.dataset.studioMods = "";
  style.textContent = css;
  document.head.append(style);
}
