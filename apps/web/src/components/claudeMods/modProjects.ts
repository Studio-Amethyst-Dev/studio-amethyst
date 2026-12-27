import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import * as Schema from "effect/Schema";
import { useGT } from "gt-react";

import { useLocalStorage } from "../../hooks/useLocalStorage";
import { newProjectId } from "../../lib/utils";
import { readProject } from "../../state/entities";
import { projectEnvironment } from "../../state/projects";
import { useAtomCommand } from "../../state/use-atom-command";
import { useAtomQueryRunner } from "../../state/use-atom-query-runner";
import { type Mod, MOD_EXTENSION, modFile, modId, parseModFile, readMods, saveMod } from "./mods";
import { useProblemText } from "./problems";

/** The manifest of a mod being made, at the root of its folder, where the agent can edit it. */
export const MANIFEST_FILE = `mod${MOD_EXTENSION}`;

/** Which projects are mods in the making: `project:<environment>:<project>` to the mod's id. */
const Links = Schema.Record(Schema.String, Schema.String);
const NO_LINKS: typeof Links.Type = {};

export const modProjectKey = (environmentId: string, projectId: string) =>
  `project:${environmentId}:${projectId}`;

export function useModProjects() {
  return useLocalStorage("t3code:studio-mod-projects:v1", NO_LINKS, Links);
}

export function projectOfKey(key: string) {
  const [, environmentId, projectId] = key.split(":");
  return environmentId && projectId
    ? readProject(scopeProjectRef(environmentId as EnvironmentId, projectId as ProjectId))
    : null;
}

export const folderName = (path: string) =>
  path
    .replace(/[\\/]+$/, "")
    .split(/[\\/]/)
    .at(-1) ?? path;

const keepEnabled = (mod: Mod) =>
  saveMod(mod, readMods().find((entry) => entry.mod.id === mod.id)?.enabled ?? false);

/** Creates, reads and writes the folder of a mod being made. */
export function useModFolder() {
  const gt = useGT();
  const problemText = useProblemText();
  const [, setLinks] = useModProjects();
  const createProject = useAtomCommand(projectEnvironment.create, { reportFailure: false });
  const writeFile = useAtomCommand(projectEnvironment.writeFile, { reportFailure: false });
  const readFile = useAtomQueryRunner(projectEnvironment.readFile, { reportFailure: false });

  const write = async (environmentId: EnvironmentId, cwd: string, mod: Mod) => {
    const result = await writeFile({
      environmentId,
      input: { cwd, relativePath: MANIFEST_FILE, contents: modFile(mod) },
    });
    return result._tag === "Success";
  };

  /** The folder's manifest, kept as the mod; `null` when the folder has none. */
  const read = async (
    environmentId: EnvironmentId,
    cwd: string,
  ): Promise<{ mod: Mod } | { error: string } | null> => {
    const result = await readFile({
      environmentId,
      input: { cwd, relativePath: MANIFEST_FILE, allowMissing: true },
    });
    if (result._tag !== "Success") return { error: gt`The mod's folder could not be read.` };
    if (result.value.exists === false) return null;
    const parsed = parseModFile(result.value.contents);
    if ("problem" in parsed) return { error: problemText(parsed.problem) };
    return keepEnabled(parsed.mod)
      ? parsed
      : { error: gt`This mod could not be kept: storage is full.` };
  };

  /** Makes a project of a folder and writes a manifest in it if it has none. */
  const open = async (
    environmentId: EnvironmentId,
    folder: string,
    existingId: ProjectId | null,
    createFolder: boolean,
  ): Promise<{ key: string; mod: Mod } | { error: string }> => {
    const cwd = folder.trim();
    let projectId = existingId;
    if (projectId === null) {
      projectId = newProjectId();
      const created = await createProject({
        environmentId,
        input: {
          projectId,
          title: folderName(cwd),
          workspaceRoot: cwd,
          createWorkspaceRootIfMissing: createFolder,
          defaultModelSelection: null,
        },
      });
      if (created._tag === "Failure") return { error: gt`This folder could not be added.` };
    }
    const found = await read(environmentId, cwd);
    if (found && "error" in found) return found;
    let mod = found?.mod;
    if (!mod) {
      const taken = new Set(readMods().map((entry) => entry.mod.id));
      let id = modId(folderName(cwd));
      for (let index = 2; taken.has(id); index += 1) id = `${modId(folderName(cwd))}-${index}`;
      mod = {
        format: "amethystmod",
        schemaVersion: 1,
        id,
        name: folderName(cwd),
        version: "0.1.0",
        author: "",
        commands: [],
        skills: [],
      };
      if (!(await write(environmentId, cwd, mod))) {
        return { error: gt`The mod's manifest could not be written in this folder.` };
      }
      keepEnabled(mod);
    }
    const key = modProjectKey(environmentId, projectId);
    const linked = mod.id;
    setLinks((current) => ({ ...current, [key]: linked }));
    return { key, mod };
  };

  return { open, read, write };
}
