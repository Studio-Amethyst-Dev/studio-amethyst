/**
 * Updates of an install that runs from its git checkout: a release is merged into the checkout and
 * the app is built again. The commit before each update is kept, so that it can be restored.
 */
import * as NodeURL from "node:url";

import {
  STUDIO_T3_BASE_VERSION,
  STUDIO_VERSION,
  StudioError,
  StudioRestorePoint,
  type StudioUpdateApplyInput,
  type StudioUpdateRollbackInput,
  type StudioUpdateStatus,
  type StudioUpdateTarget,
} from "@t3tools/contracts/studio";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Clock from "effect/Clock";
import * as DateTime from "effect/DateTime";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

import * as ServerConfig from "../config.ts";
import * as ProcessRunner from "../processRunner.ts";
import * as StudioBackup from "./StudioBackup.ts";

const REPOS: Record<StudioUpdateTarget, string> = {
  studio: "Studio-Amethyst-Dev/studio-amethyst",
  t3: "pingdotgg/t3code",
};
const POINTS_FILE = "studio-restore-points.json";
const CACHE_MS = 30 * 60 * 1000;
const TAG = /^[A-Za-z0-9][\w.+-]*$/;

const Points = Schema.fromJsonString(Schema.Array(StudioRestorePoint));
const decodePoints = Schema.decodeUnknownEffect(Points);
const encodePoints = Schema.encodeEffect(Points);
const Release = Schema.Struct({ tag_name: Schema.String, html_url: Schema.String });

const failure = (detail: string) => (cause: unknown) => new StudioError({ detail, cause });

/** Whether release `latest` is above `current`, such as `beta-1.2` above `1.1`. */
export function isNewer(latest: string, current: string): boolean {
  const parse = (version: string) => {
    const match = /(\d+(?:\.\d+)*)(-.+)?$/.exec(version);
    // `alpha-1.2` and `1.2.0-alpha` name the same release.
    const early = /^(alpha|beta)-/i.test(version);
    return match
      ? { numbers: match[1]!.split(".").map(Number), pre: early || match[2] !== undefined }
      : null;
  };
  const a = parse(latest);
  const b = parse(current);
  if (!a || !b) return false;
  for (let index = 0; index < Math.max(a.numbers.length, b.numbers.length); index += 1) {
    const difference = (a.numbers[index] ?? 0) - (b.numbers[index] ?? 0);
    if (difference !== 0) return difference > 0;
  }
  // A release comes after its own previews.
  return b.pre && !a.pre;
}

const findCheckout = Effect.fn("StudioUpdates.findCheckout")(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  let folder = path.dirname(NodeURL.fileURLToPath(import.meta.url));
  while (true) {
    const found = yield* Effect.all([
      fs.exists(path.join(folder, ".git")),
      fs.exists(path.join(folder, "pnpm-workspace.yaml")),
    ]).pipe(Effect.orElseSucceed(() => [false, false]));
    if (found[0] && found[1]) return folder;
    const parent = path.dirname(folder);
    if (parent === folder) return null;
    folder = parent;
  }
});

const run = Effect.fn("StudioUpdates.run")(function* (
  cwd: string,
  command: string,
  args: ReadonlyArray<string>,
  timeout: Duration.Input = "2 minutes",
) {
  const runner = yield* ProcessRunner.ProcessRunner;
  const env = yield* HostProcess.Environment;
  return yield* runner
    .run({
      command,
      args,
      cwd,
      timeout,
      outputMode: "truncate",
      maxOutputBytes: 1024 * 1024,
      // A production environment would leave out the tools the build needs.
      env: { ...env, NODE_ENV: "development", CI: "true", GIT_TERMINAL_PROMPT: "0" },
    })
    .pipe(Effect.mapError(failure(`Could not run ${command}.`)));
});

/** `run`, failing with what the command wrote when it does not succeed. */
const must = Effect.fn("StudioUpdates.must")(function* (
  cwd: string,
  command: string,
  args: ReadonlyArray<string>,
  timeout?: Duration.Input,
) {
  const result = yield* run(cwd, command, args, timeout);
  if (result.code === 0) return result.stdout.trim();
  const output = `${result.stdout}\n${result.stderr}`.trim().slice(-1500);
  return yield* new StudioError({ detail: `${command} ${args.join(" ")} failed:\n${output}` });
});

const t3VersionOf = (checkout: string | null) =>
  checkout === null
    ? Effect.succeed(STUDIO_T3_BASE_VERSION)
    : run(checkout, "git", ["describe", "--tags", "--abbrev=0", "--match", "v*.*.*", "HEAD"]).pipe(
        Effect.map((result) =>
          result.code === 0 ? result.stdout.trim().slice(1) : STUDIO_T3_BASE_VERSION,
        ),
      );

const cache = new Map<
  StudioUpdateTarget,
  { at: number; release: { tag: string; url: string } | null }
>();

/** The latest published release; null when the repository has none. */
const latestRelease = Effect.fn("StudioUpdates.latestRelease")(function* (
  target: StudioUpdateTarget,
) {
  const now = yield* Clock.currentTimeMillis;
  const known = cache.get(target);
  if (known && now - known.at < CACHE_MS) return known.release;
  const client = yield* HttpClient.HttpClient;
  const release = yield* client
    .execute(
      HttpClientRequest.get(`https://api.github.com/repos/${REPOS[target]}/releases/latest`).pipe(
        HttpClientRequest.setHeaders({
          accept: "application/vnd.github+json",
          "user-agent": "studio-amethyst",
        }),
      ),
    )
    .pipe(
      Effect.flatMap((response) =>
        response.status === 404
          ? Effect.succeed(null)
          : HttpClientResponse.filterStatusOk(response).pipe(
              Effect.flatMap(HttpClientResponse.schemaBodyJson(Release)),
              Effect.map((body) => ({ tag: body.tag_name, url: body.html_url })),
            ),
      ),
      Effect.timeout(Duration.seconds(10)),
      Effect.mapError(failure("Could not reach GitHub.")),
    );
  cache.set(target, { at: now, release });
  return release;
});

const pointsPath = Effect.fn("StudioUpdates.pointsPath")(function* () {
  const path = yield* Path.Path;
  const config = yield* ServerConfig.ServerConfig;
  return path.join(config.stateDir, POINTS_FILE);
});

const readPoints = Effect.fn("StudioUpdates.readPoints")(function* () {
  const fs = yield* FileSystem.FileSystem;
  const file = yield* pointsPath();
  return yield* fs.readFileString(file).pipe(
    Effect.flatMap(decodePoints),
    Effect.orElseSucceed((): ReadonlyArray<StudioRestorePoint> => []),
  );
});

export const status = Effect.fn("StudioUpdates.status")(function* () {
  const checkout = yield* findCheckout();
  const t3Version = yield* t3VersionOf(checkout);
  let checkFailed = false;

  const component = Effect.fnUntraced(function* (target: StudioUpdateTarget, current: string) {
    const release = yield* latestRelease(target).pipe(
      Effect.catch(() =>
        Effect.sync(() => {
          checkFailed = true;
          return null;
        }),
      ),
    );
    if (!release || !TAG.test(release.tag) || !isNewer(release.tag, current)) {
      return { current, available: null };
    }
    // Already merged by hand: nothing left to install.
    if (checkout !== null) {
      const merged = yield* run(checkout, "git", [
        "merge-base",
        "--is-ancestor",
        `refs/tags/${release.tag}`,
        "HEAD",
      ]);
      if (merged.code === 0) return { current, available: null };
    }
    return { current, available: { version: release.tag, url: release.url } };
  });

  const studio = yield* component("studio", STUDIO_VERSION);
  const t3 = yield* component("t3", t3Version);
  return {
    studio,
    t3,
    canInstall: checkout !== null,
    checkFailed,
    restorePoints: yield* readPoints(),
  } satisfies StudioUpdateStatus;
});

/** Installs what the checkout now holds and builds the desktop app again. */
const build = Effect.fn("StudioUpdates.build")(function* (checkout: string) {
  yield* must(checkout, "pnpm", ["install", "--frozen-lockfile"], "20 minutes");
  yield* must(checkout, "pnpm", ["run", "build:desktop"], "20 minutes");
});

/** Keeps the current commit and the user's data, before anything is changed. */
const savePoint = Effect.fn("StudioUpdates.savePoint")(function* (
  checkout: string,
  values: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const changed = yield* must(checkout, "git", ["status", "--porcelain", "--untracked-files=no"]);
  if (changed !== "") {
    return yield* new StudioError({
      detail: `Commit or set aside the changed files of ${checkout} first:\n${changed}`,
    });
  }
  const commit = yield* must(checkout, "git", ["rev-parse", "HEAD"]);
  const at = DateTime.formatIso(yield* DateTime.now);
  const point = {
    id: at.replace(/[:.]/g, "-"),
    at,
    commit,
    t3Version: yield* t3VersionOf(checkout),
    studioVersion: STUDIO_VERSION,
    backupPath: (yield* StudioBackup.create(values)).path,
  } satisfies StudioRestorePoint;
  // A reference keeps the commit even once no branch leads to it.
  yield* must(checkout, "git", ["update-ref", `refs/studio/restore/${point.id}`, commit]);
  const file = yield* pointsPath();
  const points = [point, ...(yield* readPoints())];
  yield* encodePoints(points).pipe(
    Effect.flatMap((json) => fs.writeFileString(file, json)),
    Effect.mapError(failure("Could not record the restore point.")),
  );
  return point;
});

/** Changes the code and builds it; on any failure, the code and the build go back. */
const changeCode = <E, R>(
  checkout: string,
  point: StudioRestorePoint,
  change: Effect.Effect<void, E, R>,
) =>
  change.pipe(
    Effect.andThen(build(checkout)),
    Effect.onError(() =>
      run(checkout, "git", ["merge", "--abort"]).pipe(
        Effect.andThen(must(checkout, "git", ["reset", "--keep", point.commit])),
        Effect.andThen(build(checkout)),
        Effect.ignore({ log: true }),
      ),
    ),
  );

let busy = false;
const oneAtATime = Effect.fn("StudioUpdates.oneAtATime")(function* <A, E, R>(
  effect: Effect.Effect<A, E, R>,
) {
  if (busy) return yield* new StudioError({ detail: "An update is already running." });
  busy = true;
  return yield* effect.pipe(Effect.ensuring(Effect.sync(() => (busy = false))));
});

const requireCheckout = findCheckout().pipe(
  Effect.filterOrFail(
    (checkout) => checkout !== null,
    () => new StudioError({ detail: "This install cannot update itself. Download the release." }),
  ),
);

export const apply = Effect.fn("StudioUpdates.apply")(function* (input: StudioUpdateApplyInput) {
  return yield* oneAtATime(
    Effect.gen(function* () {
      const checkout = yield* requireCheckout;
      const current = yield* status();
      const tags = input.targets.flatMap((target) => {
        const available = current[target].available;
        return available ? [{ target, tag: available.version }] : [];
      });
      if (tags.length === 0) {
        return yield* new StudioError({ detail: "There is nothing to update." });
      }
      const point = yield* savePoint(checkout, input.values);
      yield* changeCode(
        checkout,
        point,
        Effect.forEach(
          tags,
          ({ target, tag }) =>
            must(
              checkout,
              "git",
              [
                "fetch",
                "--no-tags",
                `https://github.com/${REPOS[target]}.git`,
                `+refs/tags/${tag}:refs/tags/${tag}`,
              ],
              "10 minutes",
            ).pipe(Effect.andThen(must(checkout, "git", ["merge", "--no-edit", tag]))),
          { discard: true },
        ),
      );
      return { backupPath: point.backupPath };
    }),
  );
});

export const rollback = Effect.fn("StudioUpdates.rollback")(function* (
  input: StudioUpdateRollbackInput,
) {
  return yield* oneAtATime(
    Effect.gen(function* () {
      const checkout = yield* requireCheckout;
      const target = (yield* readPoints()).find((point) => point.id === input.id);
      if (!target) return yield* new StudioError({ detail: "That restore point is gone." });
      const point = yield* savePoint(checkout, input.values);
      yield* changeCode(
        checkout,
        point,
        must(checkout, "git", ["reset", "--keep", target.commit]).pipe(Effect.asVoid),
      );
      return { backupPath: point.backupPath };
    }),
  );
});
