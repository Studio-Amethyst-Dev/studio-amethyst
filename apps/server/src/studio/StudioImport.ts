/**
 * Copies projects, discussions and provider accounts from another T3 Code data folder into this
 * one. The other database is only ever opened read-only, to take a snapshot, and nothing already
 * here is overwritten.
 */
import * as NodeOS from "node:os";
import * as NodeSqlite from "node:sqlite";

import { CommandId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ApplicationProjectEvent } from "@t3tools/contracts/applicationEvent";
import type { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { DEFAULT_SERVER_SETTINGS, ServerSettings } from "@t3tools/contracts/settings";
import {
  StudioError,
  type StudioImportInput,
  type StudioImportPreview,
  type StudioImportResult,
} from "@t3tools/contracts/studio";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";
import * as Stream from "effect/Stream";

import * as ServerSecretStore from "../auth/ServerSecretStore.ts";
import * as ServerConfig from "../config.ts";
import * as EventSink from "../orchestration-v2/EventSink.ts";
import * as OrchestrationEventStore from "../persistence/OrchestrationEventStore.ts";
import * as ServerSettingsModule from "../serverSettings.ts";
import { mapSettingsSecrets } from "../settingsSecrets.ts";
import * as StudioBackup from "./StudioBackup.ts";

const failure = (detail: string) => (cause: unknown) => new StudioError({ detail, cause });

const decodeSettings = Schema.decodeUnknownEffect(Schema.fromJsonString(ServerSettings));
const isStudioError = Schema.is(StudioError);
const encodeText = Schema.encodeSync(Schema.fromJsonString(Schema.String));
/** A string as a JSON payload spells it, without the quotes. */
const asJsonText = (value: string) => encodeText(value).slice(1, -1);

interface SourceProject {
  readonly id: string;
  readonly title: string;
  readonly workspaceRoot: string;
}

interface SourceThread {
  readonly id: string;
  readonly projectId: string;
  readonly title: string;
  readonly updatedAt: string;
  readonly parentId: string | null;
  readonly running: boolean;
}

/**
 * `~/.t3`, its `userdata`, or a backup file, to the folder that holds the database. A backup is
 * unpacked into a temporary folder that lives as long as the caller's scope.
 */
const locate = Effect.fn("StudioImport.locate")(function* (sourceDir: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const config = yield* ServerConfig.ServerConfig;
  const root = path.resolve(
    sourceDir.startsWith("~") ? `${NodeOS.homedir()}${sourceDir.slice(1)}` : sourceDir,
  );
  if (root.toLowerCase().endsWith(StudioBackup.EXTENSION)) {
    const stateDir = yield* fs
      .makeTempDirectoryScoped({ prefix: "t3-studio-backup-" })
      .pipe(Effect.mapError(failure("Could not create a temporary folder.")));
    const { baseDir } = yield* StudioBackup.unpack(root, stateDir);
    return {
      stateDir,
      baseDir,
      shownAs: root,
      database: path.join(stateDir, "statev2.sqlite"),
    };
  }
  for (const stateDir of [path.join(root, "userdata"), root]) {
    const database = path.join(stateDir, "statev2.sqlite");
    if (!(yield* fs.exists(database).pipe(Effect.orElseSucceed(() => false)))) continue;
    if (path.resolve(stateDir).toLowerCase() === path.resolve(config.stateDir).toLowerCase()) {
      return yield* new StudioError({ detail: "That folder is this Studio's own data." });
    }
    const baseDir = path.dirname(stateDir);
    return { stateDir, baseDir, shownAs: baseDir, database };
  }
  return yield* new StudioError({ detail: "No T3 Code database was found in that folder." });
});

/** Runs `use` over a private copy of the source database. */
const withSnapshot = <A, E, R>(database: string, use: (file: string) => Effect.Effect<A, E, R>) =>
  Effect.scoped(
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const folder = yield* fs
        .makeTempDirectoryScoped({ prefix: "t3-studio-import-" })
        .pipe(Effect.mapError(failure("Could not create a temporary folder.")));
      const file = path.join(folder, "statev2.sqlite");
      yield* Effect.try({
        try: () => {
          const db = new NodeSqlite.DatabaseSync(database, { readOnly: true });
          try {
            db.prepare("VACUUM INTO ?").run(file);
          } finally {
            db.close();
          }
        },
        catch: failure("Could not read the source database."),
      });
      return yield* use(file);
    }),
  );

const withSourceDatabase = <A, E>(
  file: string,
  effect: Effect.Effect<
    A,
    E,
    SqlClient.SqlClient | OrchestrationEventStore.OrchestrationEventStore
  >,
) =>
  effect.pipe(
    Effect.provide(
      // Fresh: the server's own event store must not be handed back for this database.
      Layer.fresh(
        OrchestrationEventStore.layer.pipe(
          Layer.provideMerge(NodeSqliteClient.layer({ filename: file })),
        ),
      ),
    ),
  );

const readCatalog = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const projects = yield* sql<SourceProject>`
    SELECT project_id AS id, title, workspace_root AS "workspaceRoot"
    FROM projection_projects WHERE deleted_at IS NULL ORDER BY updated_at DESC`;
  const threads = yield* sql<Omit<SourceThread, "running"> & { readonly running: number }>`
    SELECT
      thread.thread_id AS id,
      thread.project_id AS "projectId",
      thread.title,
      thread.updated_at AS "updatedAt",
      json_extract(thread.payload_json, '$.lineage.parentThreadId') AS "parentId",
      EXISTS (
        SELECT 1 FROM orchestration_v2_projection_runs AS run
        WHERE run.thread_id = thread.thread_id
          AND run.status IN ('preparing', 'starting', 'running')
      ) AS running
    FROM orchestration_v2_projection_threads AS thread
    WHERE thread.deleted_at IS NULL ORDER BY thread.updated_at DESC`;
  return {
    projects,
    threads: threads.map((thread): SourceThread => ({ ...thread, running: thread.running === 1 })),
  };
});

/** The source's settings, or the defaults when it has none this build can read. */
const readSettings = Effect.fn("StudioImport.readSettings")(function* (stateDir: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  return yield* fs.readFileString(path.join(stateDir, "settings.json")).pipe(
    Effect.flatMap(decodeSettings),
    Effect.orElseSucceed(() => DEFAULT_SERVER_SETTINGS),
  );
});

/** A thread and every thread it spawned, parents first. */
function withDescendants(rootIds: ReadonlySet<string>, threads: ReadonlyArray<SourceThread>) {
  const picked = new Set(rootIds);
  const ordered = threads.filter((thread) => picked.has(thread.id));
  for (let index = 0; index < ordered.length; index += 1) {
    for (const thread of threads) {
      if (thread.parentId === ordered[index]!.id && !picked.has(thread.id)) {
        picked.add(thread.id);
        ordered.push(thread);
      }
    }
  }
  return ordered;
}

const sameFolder = (left: string, right: string) => {
  const normalize = (value: string) => value.replace(/[\\/]+$/, "").replaceAll("\\", "/");
  return /^[a-z]:/i.test(left)
    ? normalize(left).toLowerCase() === normalize(right).toLowerCase()
    : normalize(left) === normalize(right);
};

/** What this database already holds. */
const readTarget = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const projects = yield* sql<SourceProject>`
    SELECT project_id AS id, title, workspace_root AS "workspaceRoot"
    FROM projection_projects WHERE deleted_at IS NULL`;
  // Deleted ones count too: importing must not bring a removed discussion back half-way.
  const projectIds = yield* sql<{ readonly id: string }>`
    SELECT project_id AS id FROM projection_projects`;
  const threadIds = yield* sql<{ readonly id: string }>`
    SELECT thread_id AS id FROM orchestration_v2_projection_threads`;
  return {
    projects,
    projectIds: new Set(projectIds.map((row) => row.id)),
    threadIds: new Set(threadIds.map((row) => row.id)),
  };
}).pipe(Effect.mapError(failure("Could not read this Studio's database.")));

/** The project here that a source project's discussions belong to, or null to create it. */
function matchProject(
  project: SourceProject,
  target: Effect.Success<typeof readTarget>,
  sourceScratch: string,
  targetScratch: string,
) {
  // The "No project" folder is each install's own.
  const root = sameFolder(project.workspaceRoot, sourceScratch)
    ? targetScratch
    : project.workspaceRoot;
  const existing =
    target.projects.find((entry) => sameFolder(entry.workspaceRoot, root)) ??
    target.projects.find((entry) => entry.id === project.id);
  return { id: existing?.id ?? null, workspaceRoot: root };
}

export const preview = Effect.fn("StudioImport.preview")(function* (sourceDir: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const config = yield* ServerConfig.ServerConfig;
  const serverSettings = yield* ServerSettingsModule.ServerSettingsService;
  const source = yield* locate(sourceDir);
  const catalog = yield* withSnapshot(source.database, (file) =>
    withSourceDatabase(file, readCatalog),
  ).pipe(
    Effect.mapError((error) =>
      isStudioError(error) ? error : failure("Could not read the source database.")(error),
    ),
  );
  const target = yield* readTarget;
  const sourceSettings = yield* readSettings(source.stateDir);
  const settings = yield* serverSettings.getSettings.pipe(
    Effect.mapError(failure("Could not read this Studio's settings.")),
  );
  const ids = new Set(catalog.threads.map((thread) => thread.id));
  return {
    sourceDir: source.shownAs,
    clientData: yield* fs
      .readFileString(path.join(source.stateDir, StudioBackup.CLIENT_FILE))
      .pipe(Effect.orElseSucceed(() => null)),
    // The "No project" folder is not offered: its discussions bring it along.
    projects: catalog.projects
      .filter((project) => !sameFolder(project.workspaceRoot, path.join(source.baseDir, "scratch")))
      .map((project) => ({
        ...project,
        present:
          matchProject(
            project,
            target,
            path.join(source.baseDir, "scratch"),
            path.join(config.baseDir, "scratch"),
          ).id !== null,
      })),
    // Subagent threads follow the discussion that spawned them.
    threads: catalog.threads
      .filter((thread) => thread.parentId === null || !ids.has(thread.parentId))
      .map((thread) => {
        const family = withDescendants(new Set([thread.id]), catalog.threads);
        return {
          id: thread.id,
          projectId: thread.projectId,
          title: thread.title,
          updatedAt: thread.updatedAt,
          present: target.threadIds.has(thread.id),
          running: family.some((member) => member.running),
          subagents: family.length - 1,
        };
      }),
    providers: Object.entries(sourceSettings.providerInstances).map(([id, instance]) => ({
      id,
      driver: instance.driver,
      label: instance.displayName ?? id,
      present: Object.hasOwn(settings.providerInstances, id),
    })),
  } satisfies StudioImportPreview;
}, Effect.scoped);

/** Project events and each thread's events, with ids remapped onto what is already here. */
const readEvents = Effect.fn("StudioImport.readEvents")(function* (
  projects: ReadonlySet<string>,
  threads: ReadonlyArray<SourceThread>,
  replacements: ReadonlyArray<readonly [string, string]>,
) {
  const sql = yield* SqlClient.SqlClient;
  const store = yield* OrchestrationEventStore.OrchestrationEventStore;
  // The snapshot is a private copy, so its ids can be rewritten in place.
  for (const [from, to] of replacements) {
    yield* sql`UPDATE orchestration_events SET payload_json = replace(payload_json, ${from}, ${to})`;
  }
  const through = yield* store.latestApplicationSequence;
  const projectEvents = yield* store
    .readApplicationEvents({
      afterSequence: 0,
      throughSequence: through,
      skipUnknownEventTypes: true,
    })
    .pipe(
      Stream.filter(
        (event): event is ApplicationProjectEvent =>
          "aggregateKind" in event &&
          event.aggregateKind === "project" &&
          projects.has(event.aggregateId),
      ),
      Stream.runCollect,
    );
  const threadEvents = yield* Effect.forEach(threads, (thread) =>
    store.readAgentEvents({ threadId: ThreadId.make(thread.id), skipUnknownEventTypes: true }).pipe(
      Stream.runCollect,
      Effect.map((events) => ({ thread, events: Array.from(events, (entry) => entry.event) })),
    ),
  );
  return { projectEvents: Array.from(projectEvents), threadEvents };
});

/** Secrets of the picked accounts, copied only where this Studio has none. */
const copySecrets = Effect.fn("StudioImport.copySecrets")(function* (
  stateDir: string,
  instances: ServerSettings["providerInstances"],
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const secrets = yield* ServerSecretStore.ServerSecretStore;
  const names: string[] = [];
  mapSettingsSecrets({ ...DEFAULT_SERVER_SETTINGS, providerInstances: instances }, (secret) => {
    names.push(secret.secretName);
    return secret;
  });
  for (const name of names) {
    const file = path.join(stateDir, "secrets", `${name}.bin`);
    if (!(yield* fs.exists(file))) continue;
    if (Option.isSome(yield* secrets.get(name))) continue;
    yield* secrets.set(name, yield* fs.readFile(file));
  }
});

export const run = Effect.fn("StudioImport.run")(function* (input: StudioImportInput) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const config = yield* ServerConfig.ServerConfig;
  const sink = yield* EventSink.EventSinkV2;
  const serverSettings = yield* ServerSettingsModule.ServerSettingsService;
  const source = yield* locate(input.sourceDir);
  const target = yield* readTarget;
  const failed: string[] = [];
  let skipped = 0;

  const loaded = yield* withSnapshot(source.database, (file) =>
    withSourceDatabase(
      file,
      Effect.gen(function* () {
        const catalog = yield* readCatalog;
        const roots = new Set(input.threadIds.filter((id) => !target.threadIds.has(id)));
        const threads = withDescendants(roots, catalog.threads).filter(
          (thread) => !target.threadIds.has(thread.id),
        );
        skipped += input.threadIds.length - roots.size;
        const wanted = new Set([...input.projectIds, ...threads.map((thread) => thread.projectId)]);
        const created = new Set<string>();
        const replacements: Array<readonly [string, string]> = [];
        for (const project of catalog.projects) {
          if (!wanted.has(project.id)) continue;
          const match = matchProject(
            project,
            target,
            path.join(source.baseDir, "scratch"),
            path.join(config.baseDir, "scratch"),
          );
          if (match.id === null && !target.projectIds.has(project.id)) {
            created.add(project.id);
            if (match.workspaceRoot !== project.workspaceRoot) {
              // As the JSON payload spells them.
              replacements.push([
                asJsonText(project.workspaceRoot),
                asJsonText(match.workspaceRoot),
              ]);
            }
          } else {
            skipped += input.projectIds.includes(project.id) ? 1 : 0;
            if (match.id !== null && match.id !== project.id) {
              replacements.push([project.id, match.id]);
            }
          }
        }
        return { created, ...(yield* readEvents(created, threads, replacements)) };
      }),
    ),
  ).pipe(
    Effect.mapError((error) =>
      isStudioError(error) ? error : failure("Could not read the source database.")(error),
    ),
  );

  let projects = 0;
  const createdProjects = new Set<string>();
  for (const event of loaded.projectEvents) {
    const { sequence: _sequence, ...unsequenced } = event;
    const committed = yield* sink
      .commitProjectCommand({
        commandId: CommandId.make(`studio-import:${event.eventId}`),
        projectId: ProjectId.make(event.aggregateId),
        commandType: "studio.import",
        acceptedAt: yield* DateTime.now,
        event: unsequenced,
      })
      .pipe(Effect.option);
    if (Option.isNone(committed)) failed.push(event.aggregateId);
    else if (event.type === "project.created") createdProjects.add(event.aggregateId);
  }
  projects = createdProjects.size;

  let threads = 0;
  let messages = 0;
  for (const { thread, events } of loaded.threadEvents) {
    const written = yield* sink.write({ events }).pipe(Effect.option);
    if (Option.isNone(written)) {
      failed.push(thread.title);
      continue;
    }
    if (thread.parentId === null) threads += 1;
    messages += new Set(
      events.flatMap((event) => (event.type === "message.updated" ? [event.payload.id] : [])),
    ).size;
  }

  // Files sent with messages; an existing file is left as it is.
  yield* Effect.gen(function* () {
    const from = path.join(source.stateDir, "attachments");
    if (loaded.threadEvents.length === 0 || !(yield* fs.exists(from))) return;
    yield* fs.copy(from, path.join(config.stateDir, "attachments"), { overwrite: false });
  }).pipe(Effect.catch(() => Effect.sync(() => failed.push("attachments"))));

  let providers = 0;
  const sourceSettings = yield* readSettings(source.stateDir);
  const settings = yield* serverSettings.getSettings.pipe(
    Effect.mapError(failure("Could not read this Studio's settings.")),
  );
  for (const id of input.providerIds) {
    const instanceId = id as ProviderInstanceId;
    const instance = sourceSettings.providerInstances[instanceId];
    if (instance === undefined || Object.hasOwn(settings.providerInstances, id)) {
      skipped += 1;
      continue;
    }
    const added = yield* copySecrets(source.stateDir, { [instanceId]: instance }).pipe(
      Effect.andThen(
        serverSettings.updateProviderInstance({ operation: "create", instanceId, instance }),
      ),
      Effect.option,
    );
    if (Option.isNone(added)) failed.push(id);
    else providers += 1;
  }
  // Favorite models come along with their account.
  const mine = settings.favorites ?? [];
  const favorites = (sourceSettings.favorites ?? []).filter(
    (favorite) =>
      !mine.some((entry) => entry.provider === favorite.provider && entry.model === favorite.model),
  );
  if (input.providerIds.length > 0 && favorites.length > 0) {
    yield* serverSettings
      .updateSettings({ favorites: [...mine, ...favorites] })
      .pipe(Effect.option);
  }

  return { projects, threads, messages, providers, skipped, failed } satisfies StudioImportResult;
}, Effect.scoped);
