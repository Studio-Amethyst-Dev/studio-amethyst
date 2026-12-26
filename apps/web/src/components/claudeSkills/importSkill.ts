export interface SkillDraft {
  readonly name: string;
  readonly description: string;
  readonly instructions: string;
  readonly files: ReadonlyArray<{ readonly path: string; readonly contentBase64: string }>;
}

const MAX_IMPORT_BYTES = 2_000_000;

/** A title as a folder and command name: "Mon Skill !" becomes "mon-skill". */
export const skillName = (title: string) =>
  title
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);

function headerValue(header: string, key: string): string {
  const line = header.split(/\r?\n/).find((entry) => entry.startsWith(`${key}:`));
  const value = line?.slice(key.length + 1).trim() ?? "";
  return /^(["']).*\1$/.test(value) ? value.slice(1, -1) : value;
}

export function parseImportedSkill(fallbackName: string, document: string): SkillDraft {
  const match = /^﻿?---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(document);
  const header = match?.[1] ?? "";
  return {
    name: skillName(headerValue(header, "name") || fallbackName),
    description: headerValue(header, "description"),
    instructions: (match ? match[2]! : document).trim(),
    files: [],
  };
}

const toBase64 = async (file: File) => {
  let binary = "";
  for (const byte of new Uint8Array(await file.arrayBuffer())) binary += String.fromCharCode(byte);
  return btoa(binary);
};

/** One .md file, or a picked folder that holds a SKILL.md. Null when there is neither. */
export async function readSkillImport(files: ReadonlyArray<File>): Promise<SkillDraft | null> {
  if (files.reduce((sum, file) => sum + file.size, 0) > MAX_IMPORT_BYTES) return null;
  const inFolder = (file: File) => file.webkitRelativePath.split("/").slice(1).join("/");
  const main =
    files.find((file) => inFolder(file) === "SKILL.md") ??
    (files.length === 1 && files[0]!.name.toLowerCase().endsWith(".md") ? files[0] : undefined);
  if (!main) return null;
  const folder = main.webkitRelativePath.split("/")[0];
  const draft = parseImportedSkill(folder || main.name.replace(/\.md$/i, ""), await main.text());
  const others = await Promise.all(
    files
      .filter((file) => file !== main && inFolder(file) !== "")
      .map(async (file) => ({ path: inFolder(file), contentBase64: await toBase64(file) })),
  );
  return { ...draft, files: others };
}
