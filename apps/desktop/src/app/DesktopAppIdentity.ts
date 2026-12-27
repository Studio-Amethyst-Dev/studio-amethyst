import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";

import * as ElectronApp from "../electron/ElectronApp.ts";
import * as DesktopAssets from "./DesktopAssets.ts";
import * as DesktopEnvironment from "./DesktopEnvironment.ts";
import * as DesktopUserData from "./DesktopUserData.ts";

const COMMIT_HASH_PATTERN = /^[0-9a-f]{7,40}$/i;
const COMMIT_HASH_DISPLAY_LENGTH = 12;

const AppPackageMetadata = Schema.Struct({
  t3codeCommitHash: Schema.optional(Schema.String),
});
const decodeAppPackageMetadata = Schema.decodeEffect(Schema.fromJsonString(AppPackageMetadata));

export class DesktopAppIdentity extends Context.Service<
  DesktopAppIdentity,
  {
    readonly resolveUserDataPath: Effect.Effect<
      string,
      DesktopUserData.DesktopUserDataInitializationError
    >;
    readonly configure: Effect.Effect<void>;
  }
>()("@t3tools/desktop/app/DesktopAppIdentity") {}

const normalizeCommitHash = (value: string): Option.Option<string> => {
  const trimmed = value.trim();
  return COMMIT_HASH_PATTERN.test(trimmed)
    ? Option.some(trimmed.slice(0, COMMIT_HASH_DISPLAY_LENGTH).toLowerCase())
    : Option.none();
};

/** @public */
export const make = Effect.gen(function* () {
  const assets = yield* DesktopAssets.DesktopAssets;
  const electronApp = yield* ElectronApp.ElectronApp;
  const environment = yield* DesktopEnvironment.DesktopEnvironment;
  const fileSystem = yield* FileSystem.FileSystem;
  const userDataContext = yield* Effect.context<FileSystem.FileSystem | Path.Path>();
  const commitHashCache = yield* Ref.make<Option.Option<Option.Option<string>>>(Option.none());

  const resolveEmbeddedCommitHash = Effect.gen(function* () {
    const packageJsonPath = environment.path.join(environment.appRoot, "package.json");
    const raw = yield* fileSystem.readFileString(packageJsonPath).pipe(Effect.option);
    return yield* Option.match(raw, {
      onNone: () => Effect.succeed(Option.none<string>()),
      onSome: (value) =>
        decodeAppPackageMetadata(value).pipe(
          Effect.map((parsed) =>
            Option.fromNullishOr(parsed.t3codeCommitHash).pipe(Option.flatMap(normalizeCommitHash)),
          ),
          Effect.orElseSucceed(() => Option.none<string>()),
        ),
    });
  });

  const resolveAboutCommitHash = Effect.gen(function* () {
    const cached = yield* Ref.get(commitHashCache);
    if (Option.isSome(cached)) {
      return cached.value;
    }

    const override = Option.flatMap(environment.commitHashOverride, normalizeCommitHash);
    if (Option.isSome(override)) {
      yield* Ref.set(commitHashCache, Option.some(override));
      return override;
    }

    if (!environment.isPackaged) {
      const empty = Option.none<string>();
      yield* Ref.set(commitHashCache, Option.some(empty));
      return empty;
    }

    const commitHash = yield* resolveEmbeddedCommitHash;
    yield* Ref.set(commitHashCache, Option.some(commitHash));
    return commitHash;
  });

  const userDataPath = DesktopUserData.resolveUserDataPath(environment).pipe(
    Effect.provide(userDataContext),
  );

  // Windows search lists what the Start menu folder holds.
  const startMenuShortcut = Effect.fn("desktop.appIdentity.startMenuShortcut")(function* (
    appUserModelId: string,
    icon: string,
  ) {
    const { path } = environment;
    const link = path.join(
      environment.appDataDirectory,
      "Microsoft/Windows/Start Menu/Programs/Studio Amethyst.lnk",
    );
    const has = (file: string) => fileSystem.exists(file).pipe(Effect.orElseSucceed(() => false));
    const exists = yield* has(link);
    const executable = yield* HostProcess.ExecutablePath;
    const launcher = path.join(environment.rootDir, "Lancer-Studio-Amethyst.vbs");
    const useLauncher = !environment.isPackaged && (yield* has(launcher));
    // A checkout without the launcher, such as a worktree, must not take over an existing shortcut.
    if (exists && !environment.isPackaged && !useLauncher) return null;
    const windows = (yield* HostProcess.Environment).SystemRoot ?? "C:\\Windows";
    const target = useLauncher
      ? { target: path.join(windows, "System32/wscript.exe"), args: `"${launcher}"` }
      : {
          target: executable,
          ...(environment.isPackaged ? {} : { args: `"${environment.appRoot}"` }),
        };
    return {
      link,
      operation: exists ? ("update" as const) : ("create" as const),
      options: {
        ...target,
        icon: environment.isPackaged ? executable : icon,
        iconIndex: 0,
        appUserModelId,
      },
    };
  });

  const configure = Effect.gen(function* () {
    const commitHash = yield* resolveAboutCommitHash;
    // Electron strips spaces but keeps parentheses in its User-Agent token, breaking Turnstile in preview sessions.
    yield* electronApp.setName(
      `${environment.branding.baseName} ${environment.branding.stageLabel}`,
    );
    yield* electronApp.setAboutPanelOptions({
      applicationName: environment.displayName,
      applicationVersion: environment.appVersion,
      version: Option.getOrElse(commitHash, () => "unknown"),
    });

    if (environment.platform === "win32") {
      // One identity in every mode: Windows drops the toasts of an id it has no shortcut for.
      const appUserModelId = DesktopEnvironment.STUDIO_APP_USER_MODEL_ID;
      yield* electronApp.setAppUserModelId(appUserModelId);
      yield* electronApp.setName("Studio Amethyst");
      const icon = environment.path.join(environment.rootDir, "apps/desktop/build/icon.ico");
      const shortcut = yield* startMenuShortcut(appUserModelId, icon);
      yield* electronApp.registerToastIdentity({
        appUserModelId,
        displayName: "Studio Amethyst",
        ...(environment.isPackaged
          ? {}
          : {
              iconPath: environment.path.join(
                environment.rootDir,
                "apps/desktop/resources/studio-amethyst.png",
              ),
            }),
        ...(shortcut === null ? {} : { shortcut }),
      });
      // Without its own icon a window shows Electron's.
      if (!environment.isPackaged) yield* electronApp.setWindowsIcon(icon);
    }

    // Packaged bundles carry their icon in Info.plist; setting it again overwrites the user's custom icon.
    if (environment.platform === "darwin" && !environment.isPackaged) {
      const iconPaths = yield* assets.iconPaths;
      yield* Option.match(iconPaths.png, {
        onNone: () => Effect.void,
        onSome: electronApp.setDockIcon,
      });
    }
  }).pipe(Effect.withSpan("desktop.appIdentity.configure"));

  return DesktopAppIdentity.of({
    resolveUserDataPath: userDataPath,
    configure,
  });
});

export const layer = Layer.effect(DesktopAppIdentity, make);
