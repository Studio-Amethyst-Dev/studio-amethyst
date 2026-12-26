import * as NodeOS from "node:os";

import * as HostProcess from "@t3tools/shared/HostProcess";
import { resolveCommandPaths } from "@t3tools/shared/shell";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

/**
 * Where pip and cli-hub put commands, often left off the PATH: Python's per-user and per-install
 * `Scripts` folders on Windows, and cli-hub's own binaries.
 */
const extraFolders = Effect.fn("SoftwareConnections.extraFolders")(function* (
  platform: NodeJS.Platform,
  env: NodeJS.ProcessEnv,
  home: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const folders = [path.join(home, ".cli-hub", "bin"), path.join(home, ".cli-anything", "bin")];
  if (platform !== "win32") return [...folders, path.join(home, ".local", "bin")];
  const roaming = env.APPDATA ?? path.join(home, "AppData", "Roaming");
  const local = env.LOCALAPPDATA ?? path.join(home, "AppData", "Local");
  for (const root of [path.join(roaming, "Python"), path.join(local, "Programs", "Python")]) {
    const versions = yield* fs.readDirectory(root).pipe(Effect.orElseSucceed(() => []));
    // Newest Python first.
    for (const version of versions.toSorted().toReversed()) {
      if (/^python/i.test(version)) folders.push(path.join(root, version, "Scripts"));
    }
  }
  return folders;
});

/** The full path of a command, looked up afresh: a bridge may have been installed just now. */
export const findCommand = Effect.fn("SoftwareConnections.findCommand")(function* (
  name: string,
  home = NodeOS.homedir(),
) {
  const platform = yield* HostProcess.Platform;
  const env = yield* HostProcess.Environment;
  const search = [env.PATH ?? env.Path ?? "", ...(yield* extraFolders(platform, env, home))];
  const matches = yield* resolveCommandPaths(name, {
    env: { ...env, PATH: search.join(platform === "win32" ? ";" : ":") },
    until: () => true,
  });
  return matches[0] ?? null;
});
