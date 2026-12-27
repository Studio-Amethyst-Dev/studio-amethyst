/**
 * A `.amethystbackup` is one SQLite file: a copy of the discussion database, plus a table holding
 * the server settings, the attachments and the client's own settings and mods. Secrets and sign-in
 * sessions are left out.
 */
import * as NodeOS from "node:os";
import * as NodeSqlite from "node:sqlite";

import { StudioError } from "@t3tools/contracts/studio";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

import * as ServerConfig from "../config.ts";

export const EXTENSION = ".amethystbackup";
export const CLIENT_FILE = "studio-client.json";

const TABLE = "studio_backup";
const SIGN_INS = ["auth_pairing_links", "auth_sessions", "auth_connect_devices"];

const failure = (detail: string) => (cause: unknown) => new StudioError({ detail, cause });

const withDatabase = <A, E, R>(
  file: string,
  readOnly: boolean,
  use: (db: NodeSqlite.DatabaseSync) => Effect.Effect<A, E, R>,
) =>
  Effect.acquireUseRelease(
    Effect.try({
      try: () => new NodeSqlite.DatabaseSync(file, { readOnly }),
      catch: failure("Could not open the database."),
    }),
    use,
    (db) => Effect.sync(() => db.close()),
  );

const sql = <A>(detail: string, run: () => A) => Effect.try({ try: run, catch: failure(detail) });

export const saveClientData = Effect.fn("StudioBackup.saveClientData")(function* (values: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const config = yield* ServerConfig.ServerConfig;
  const file = path.join(config.stateDir, CLIENT_FILE);
  // Renamed into place, so a crash never leaves half a file.
  yield* fs
    .writeFileString(`${file}.tmp`, values)
    .pipe(
      Effect.andThen(fs.rename(`${file}.tmp`, file)),
      Effect.mapError(failure("Could not save the Studio's settings and mods.")),
    );
});

export const create = Effect.fn("StudioBackup.create")(function* (values: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const config = yield* ServerConfig.ServerConfig;
  const stamp = DateTime.formatIso(yield* DateTime.now).replace(/[:.]/g, "-");
  yield* saveClientData(values);

  return yield* Effect.gen(function* () {
    const downloads = path.join(NodeOS.homedir(), "Downloads");
    const folder = (yield* fs.exists(downloads)) ? downloads : path.join(config.baseDir, "backups");
    yield* fs.makeDirectory(folder, { recursive: true });
    const file = path.join(folder, `studio-amethyst-${stamp}${EXTENSION}`);

    yield* withDatabase(config.dbPath, true, (source) =>
      sql("Could not copy the database.", () => source.prepare("VACUUM INTO ?").run(file)),
    );

    const stored: Array<readonly [string, Uint8Array]> = [
      ["base-dir", new TextEncoder().encode(config.baseDir)],
      [CLIENT_FILE, new TextEncoder().encode(values)],
    ];
    const settings = path.join(config.stateDir, "settings.json");
    if (yield* fs.exists(settings)) stored.push(["settings.json", yield* fs.readFile(settings)]);

    yield* withDatabase(file, false, (db) =>
      Effect.gen(function* () {
        const add = yield* sql("Could not write the backup.", () => {
          db.exec("PRAGMA secure_delete = ON");
          const tables = new Set(
            db
              .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
              .all()
              .map((row) => row.name),
          );
          for (const name of SIGN_INS) if (tables.has(name)) db.exec(`DELETE FROM ${name}`);
          db.exec(`CREATE TABLE ${TABLE} (name TEXT PRIMARY KEY, data BLOB NOT NULL)`);
          const insert = db.prepare(`INSERT INTO ${TABLE} VALUES (?, ?)`);
          for (const [name, data] of stored) insert.run(name, data);
          return insert;
        });
        if (!(yield* fs.exists(config.attachmentsDir))) return;
        // One at a time: attachments together can be larger than memory should hold.
        for (const name of yield* fs.readDirectory(config.attachmentsDir)) {
          const attachment = path.join(config.attachmentsDir, name);
          if ((yield* fs.stat(attachment)).type !== "File") continue;
          const data = yield* fs.readFile(attachment);
          yield* sql("Could not write the backup.", () => add.run(`attachments/${name}`, data));
        }
      }),
    );
    return { path: file };
  }).pipe(Effect.mapError(failure("Could not write the backup.")));
});

/** Writes a backup back out as the data folder the import reads. */
export const unpack = Effect.fn("StudioBackup.unpack")(function* (file: string, folder: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  return yield* withDatabase(file, true, (db) =>
    Effect.gen(function* () {
      const names = yield* sql("That file is not a Studio Amethyst backup.", () =>
        db
          .prepare(`SELECT name FROM ${TABLE}`)
          .all()
          .map((row) => String(row.name)),
      );
      const read = db.prepare(`SELECT data FROM ${TABLE} WHERE name = ?`);
      yield* fs.makeDirectory(path.join(folder, "attachments"), { recursive: true });
      let baseDir = folder;
      for (const name of names) {
        const data = yield* sql("Could not read the backup.", () => {
          return read.get(name)!.data as Uint8Array;
        });
        if (name === "base-dir") {
          baseDir = new TextDecoder().decode(data);
        } else if (name === CLIENT_FILE || name === "settings.json") {
          yield* fs.writeFile(path.join(folder, name), data);
        } else if (name.startsWith("attachments/")) {
          // Only the file name is used: a row may not write outside the folder.
          yield* fs.writeFile(path.join(folder, "attachments", path.basename(name)), data);
        }
      }
      yield* sql("Could not read the backup.", () =>
        db.prepare("VACUUM INTO ?").run(path.join(folder, "statev2.sqlite")),
      );
      return { baseDir };
    }),
  ).pipe(Effect.mapError(failure("That file is not a Studio Amethyst backup.")));
});
