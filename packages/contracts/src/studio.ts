import * as Schema from "effect/Schema";

import { ProjectId } from "./baseSchemas.ts";

import { TrimmedNonEmptyString } from "./baseSchemas.ts";

/** The longest history a summary request may carry. */
export const STUDIO_SUMMARY_MAX_CHARS = 120_000;

export const StudioImportPreviewInput = Schema.Struct({
  /** The other install's home folder, such as `~/.t3`, or its `userdata`. */
  sourceDir: TrimmedNonEmptyString,
});
export type StudioImportPreviewInput = typeof StudioImportPreviewInput.Type;

export const StudioImportProject = Schema.Struct({
  id: TrimmedNonEmptyString,
  title: Schema.String,
  workspaceRoot: Schema.String,
  /** Already here, so its discussions join the project that exists. */
  present: Schema.Boolean,
});
export type StudioImportProject = typeof StudioImportProject.Type;

export const StudioImportThread = Schema.Struct({
  id: TrimmedNonEmptyString,
  projectId: Schema.String,
  title: Schema.String,
  updatedAt: Schema.String,
  present: Schema.Boolean,
  /** A reply is still being written there; it can be imported once it ends. */
  running: Schema.Boolean,
  subagents: Schema.Number,
});
export type StudioImportThread = typeof StudioImportThread.Type;

export const StudioImportProvider = Schema.Struct({
  id: TrimmedNonEmptyString,
  driver: Schema.String,
  label: Schema.String,
  present: Schema.Boolean,
});
export type StudioImportProvider = typeof StudioImportProvider.Type;

export const StudioImportPreview = Schema.Struct({
  sourceDir: Schema.String,
  projects: Schema.Array(StudioImportProject),
  threads: Schema.Array(StudioImportThread),
  providers: Schema.Array(StudioImportProvider),
  /** The source's Studio settings and mods, when it carries them; merged by the client. */
  clientData: Schema.NullOr(Schema.String),
});
export type StudioImportPreview = typeof StudioImportPreview.Type;

/** A whole client document: settings, calibrations, sounds and mods of one device. */
export const StudioClientDataInput = Schema.Struct({
  values: Schema.String.check(Schema.isMaxLength(20_000_000)),
});
export type StudioClientDataInput = typeof StudioClientDataInput.Type;

export const StudioBackupResult = Schema.Struct({ path: Schema.String });
export type StudioBackupResult = typeof StudioBackupResult.Type;

export const StudioImportInput = Schema.Struct({
  sourceDir: TrimmedNonEmptyString,
  projectIds: Schema.Array(Schema.String),
  threadIds: Schema.Array(Schema.String),
  providerIds: Schema.Array(Schema.String),
});
export type StudioImportInput = typeof StudioImportInput.Type;

/** Nothing already here is ever overwritten; `skipped` counts what was left alone. */
export const StudioImportResult = Schema.Struct({
  projects: Schema.Number,
  threads: Schema.Number,
  messages: Schema.Number,
  providers: Schema.Number,
  skipped: Schema.Number,
  failed: Schema.Array(Schema.String),
});
export type StudioImportResult = typeof StudioImportResult.Type;

export const StudioSummarizeInput = Schema.Struct({
  /** A text generator of this environment's settings. */
  generatorId: TrimmedNonEmptyString,
  model: TrimmedNonEmptyString,
  text: TrimmedNonEmptyString.check(Schema.isMaxLength(STUDIO_SUMMARY_MAX_CHARS)),
});
export type StudioSummarizeInput = typeof StudioSummarizeInput.Type;

export const StudioSummary = Schema.Struct({ summary: Schema.String });
export type StudioSummary = typeof StudioSummary.Type;

export const StudioPromptHistoryInput = Schema.Struct({
  scope: Schema.Literals(["thread", "project"]),
  /** The thread or project id. */
  id: TrimmedNonEmptyString,
  /** Changes when a new message is sent, so a cached answer is asked again. */
  revision: Schema.optional(Schema.String),
});
export type StudioPromptHistoryInput = typeof StudioPromptHistoryInput.Type;

export const StudioPrompt = Schema.Struct({
  messageId: Schema.String,
  threadId: Schema.String,
  threadTitle: Schema.String,
  text: Schema.String,
  at: Schema.String,
  /** Its place among every prompt of the scope, from 1. */
  number: Schema.Number,
});
export type StudioPrompt = typeof StudioPrompt.Type;

export const StudioPromptHistory = Schema.Struct({ prompts: Schema.Array(StudioPrompt) });
export type StudioPromptHistory = typeof StudioPromptHistory.Type;

/** What every discussion of a project is given: its instructions and reference documents. */
export const StudioProjectContext = Schema.Struct({
  instructions: Schema.String.check(Schema.isMaxLength(20_000)),
  /** Paths relative to the project's folder. */
  documents: Schema.Array(Schema.String).check(Schema.isMaxLength(50)),
  /** When each document was added, as an ISO date by its path. */
  addedAt: Schema.optional(Schema.Record(Schema.String, Schema.String)),
  /** Instructions of one discussion only, by its thread id. */
  threadInstructions: Schema.optional(Schema.Record(Schema.String, Schema.String)),
});
export type StudioProjectContext = typeof StudioProjectContext.Type;

export const StudioTranscriptInput = Schema.Struct({ threadId: TrimmedNonEmptyString });
export type StudioTranscriptInput = typeof StudioTranscriptInput.Type;

/** Every message of a discussion, oldest first, for the text export. */
export const StudioTranscript = Schema.Struct({
  title: Schema.String,
  messages: Schema.Array(
    Schema.Struct({ role: Schema.String, text: Schema.String, at: Schema.String }),
  ),
});
export type StudioTranscript = typeof StudioTranscript.Type;

export const StudioProjectContextInput = Schema.Struct({ projectId: ProjectId });
export const StudioProjectContextSaveInput = Schema.Struct({
  projectId: ProjectId,
  /** What is left out stays as it was. */
  instructions: Schema.optional(StudioProjectContext.fields.instructions),
  documents: Schema.optional(StudioProjectContext.fields.documents),
  addedAt: StudioProjectContext.fields.addedAt,
  /** One discussion's own instructions; an empty text removes them. */
  thread: Schema.optional(
    Schema.Struct({
      threadId: TrimmedNonEmptyString,
      instructions: Schema.String.check(Schema.isMaxLength(20_000)),
    }),
  ),
  /** Files copied to the environment and attached, for those that are not in the project. */
  files: Schema.optional(
    Schema.Array(
      Schema.Struct({
        name: TrimmedNonEmptyString,
        contentBase64: Schema.String.check(Schema.isMaxLength(7_000_000)),
      }),
    ).check(Schema.isMaxLength(10)),
  ),
});
export type StudioProjectContextSaveInput = typeof StudioProjectContextSaveInput.Type;

export class StudioError extends Schema.TaggedError<StudioError>()("StudioError", {
  detail: Schema.String,
  cause: Schema.optional(Schema.Defect()),
}) {
  override get message() {
    return this.detail;
  }
}

/** claude-mem on the environment's machine. No token or account detail ever leaves it. */
export const StudioMemoryStatus = Schema.Struct({
  installed: Schema.Boolean,
  cloudSync: Schema.Boolean,
});
export type StudioMemoryStatus = typeof StudioMemoryStatus.Type;

export const StudioCloudSyncInput = Schema.Struct({
  /** The project folder claude-mem connects from. */
  cwd: TrimmedNonEmptyString,
});
export type StudioCloudSyncInput = typeof StudioCloudSyncInput.Type;

export const StudioCloudSync = Schema.Struct({
  /** The cmem.ai page where this computer is approved. */
  url: Schema.String,
});
export type StudioCloudSync = typeof StudioCloudSync.Type;

export const StudioSkillCheckInput = Schema.Struct({
  name: TrimmedNonEmptyString,
  /** Writes the skill again into the agents' folders before checking. */
  repair: Schema.Boolean,
});
export type StudioSkillCheckInput = typeof StudioSkillCheckInput.Type;

/** Where a skill stands on the environment's machine. */
export const StudioSkillCheck = Schema.Struct({
  inLibrary: Schema.Boolean,
  enabled: Schema.Boolean,
  folders: Schema.Array(Schema.Struct({ path: Schema.String, present: Schema.Boolean })),
});
export type StudioSkillCheck = typeof StudioSkillCheck.Type;

export const StudioTokenCountInput = Schema.Struct({
  /** The account the request will be sent with. */
  instanceId: TrimmedNonEmptyString,
  model: TrimmedNonEmptyString,
  text: Schema.String.check(Schema.isMaxLength(2_000_000)),
});
export type StudioTokenCountInput = typeof StudioTokenCountInput.Type;

export const StudioTokenBackend = Schema.Literals([
  "openai",
  "claude",
  "gemini",
  "ollama",
  "openrouter",
  "other",
]);
export type StudioTokenBackend = typeof StudioTokenBackend.Type;

export const StudioTokenCount = Schema.Struct({
  tokens: Schema.Number,
  backend: StudioTokenBackend,
  /** `service` asked the model's own service; `tokenizer` is OpenAI's; else an estimate. */
  method: Schema.Literals(["service", "tokenizer", "calibrated"]),
  contextWindow: Schema.optional(Schema.Number),
});
export type StudioTokenCount = typeof StudioTokenCount.Type;

export const StudioSkillLinkInput = Schema.Struct({
  link: TrimmedNonEmptyString.check(Schema.isMaxLength(2_000)),
});

/** What a link holds, ready to be saved in the skill library. */
export const StudioSkillSource = Schema.Struct({
  skills: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      document: Schema.String,
      files: Schema.Array(Schema.Struct({ path: Schema.String, contentBase64: Schema.String })),
    }),
  ),
  log: Schema.Array(Schema.String),
});
export type StudioSkillSource = typeof StudioSkillSource.Type;

export const StudioDiskSkill = Schema.Struct({
  folder: Schema.String,
  name: Schema.String,
  description: Schema.String,
  enabled: Schema.Boolean,
});
export type StudioDiskSkill = typeof StudioDiskSkill.Type;

export const StudioDiskSkills = Schema.Struct({
  /** The user's skill folder, to open in the file manager. */
  root: Schema.String,
  skills: Schema.Array(StudioDiskSkill),
});
export type StudioDiskSkills = typeof StudioDiskSkills.Type;

export const StudioSkillGuideCommand = Schema.Struct({
  command: Schema.String,
  description: Schema.NullOr(Schema.String),
  example: Schema.NullOr(Schema.String),
});
export type StudioSkillGuideCommand = typeof StudioSkillGuideCommand.Type;

/** What each installed skill offers, read from its SKILL.md. */
export const StudioSkillGuide = Schema.Struct({
  skills: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      description: Schema.String,
      commands: Schema.Array(StudioSkillGuideCommand),
    }),
  ),
});
export type StudioSkillGuide = typeof StudioSkillGuide.Type;

/** Turns off or suspends the computer the environment runs on. */
export const StudioPowerInput = Schema.Struct({ action: Schema.Literals(["shutdown", "sleep"]) });
export type StudioPowerInput = typeof StudioPowerInput.Type;

export const StudioModelRatesInput = Schema.Struct({
  models: Schema.Array(TrimmedNonEmptyString).check(Schema.isMaxLength(100)),
});
export type StudioModelRatesInput = typeof StudioModelRatesInput.Type;

/** US dollars per token. A model without a published price is left out. */
export const StudioModelRates = Schema.Struct({
  rates: Schema.Array(
    Schema.Struct({
      model: Schema.String,
      input: Schema.Number,
      output: Schema.Number,
      cacheRead: Schema.NullOr(Schema.Number),
      cacheWrite: Schema.Number,
    }),
  ),
});
export type StudioModelRates = typeof StudioModelRates.Type;

export const StudioApiBalanceInput = Schema.Struct({ instanceId: TrimmedNonEmptyString });
export type StudioApiBalanceInput = typeof StudioApiBalanceInput.Type;

export const StudioApiBalance = Schema.Struct({
  /** Whether the service can be asked at all. */
  supported: Schema.Boolean,
  remainingUsd: Schema.NullOr(Schema.Number),
});
export type StudioApiBalance = typeof StudioApiBalance.Type;

export const StudioDiskSkillChangeInput = Schema.Struct({
  folder: TrimmedNonEmptyString,
  action: Schema.Literals(["enable", "disable", "remove"]),
});

/** The version of this edition; releases of the Studio are compared with it. */
export const STUDIO_VERSION = "1.2.0-alpha";
/** The same release as the interface and the guide name it. */
export const STUDIO_VERSION_LABEL = "Alpha 1.2";
/** The T3 Code release the Studio is built on, for installs without a git checkout. */
export const STUDIO_T3_BASE_VERSION = "0.1.19-nightly.20261226.6833";

export const StudioUpdateTarget = Schema.Literals(["studio", "t3"]);
export type StudioUpdateTarget = typeof StudioUpdateTarget.Type;

export const StudioUpdateComponent = Schema.Struct({
  current: Schema.String,
  /** A published release newer than what is installed. */
  available: Schema.NullOr(Schema.Struct({ version: Schema.String, url: Schema.String })),
});
export type StudioUpdateComponent = typeof StudioUpdateComponent.Type;

/** The state of the code just before an update. */
export const StudioRestorePoint = Schema.Struct({
  id: Schema.String,
  at: Schema.String,
  commit: Schema.String,
  t3Version: Schema.String,
  studioVersion: Schema.String,
  backupPath: Schema.String,
});
export type StudioRestorePoint = typeof StudioRestorePoint.Type;

export const StudioUpdateStatus = Schema.Struct({
  studio: StudioUpdateComponent,
  t3: StudioUpdateComponent,
  /** False for an install that is not a git checkout: it can only be told about releases. */
  canInstall: Schema.Boolean,
  /** GitHub could not be asked, so "nothing available" means nothing is known. */
  checkFailed: Schema.Boolean,
  restorePoints: Schema.Array(StudioRestorePoint),
});
export type StudioUpdateStatus = typeof StudioUpdateStatus.Type;

export const StudioUpdateStatusInput = Schema.Struct({});

export const StudioUpdateApplyInput = Schema.Struct({
  targets: Schema.Array(StudioUpdateTarget),
  values: StudioClientDataInput.fields.values,
});
export type StudioUpdateApplyInput = typeof StudioUpdateApplyInput.Type;

export const StudioUpdateRollbackInput = Schema.Struct({
  id: Schema.String,
  values: StudioClientDataInput.fields.values,
});
export type StudioUpdateRollbackInput = typeof StudioUpdateRollbackInput.Type;

export const StudioUpdateResult = Schema.Struct({ backupPath: Schema.String });
export type StudioUpdateResult = typeof StudioUpdateResult.Type;
