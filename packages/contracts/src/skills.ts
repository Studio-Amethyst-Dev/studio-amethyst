import * as Schema from "effect/Schema";

import { ProjectId, TrimmedNonEmptyString } from "./baseSchemas.ts";

/** A skill's name is its folder name and its `/command`. */
export const LibrarySkillName = TrimmedNonEmptyString.check(
  Schema.isPattern(/^[a-z0-9][a-z0-9-]{0,63}$/),
);

export const LIBRARY_SKILL_MAX_CHARS = 200_000;

const Instructions = Schema.String.check(Schema.isMaxLength(LIBRARY_SKILL_MAX_CHARS));

export const LibrarySkill = Schema.Struct({
  name: LibrarySkillName,
  description: Schema.String,
  instructions: Instructions,
  enabled: Schema.Boolean,
  /** Absent for a skill that applies everywhere. */
  projectId: Schema.optional(ProjectId),
});
export type LibrarySkill = typeof LibrarySkill.Type;

/** A file beside SKILL.md in an imported skill folder. */
export const LibrarySkillFile = Schema.Struct({
  path: TrimmedNonEmptyString,
  contentBase64: Schema.String.check(Schema.isMaxLength(LIBRARY_SKILL_MAX_CHARS * 4)),
});

export const LibrarySkillList = Schema.Struct({ skills: Schema.Array(LibrarySkill) });
export type LibrarySkillList = typeof LibrarySkillList.Type;

export const LibrarySkillSaveInput = Schema.Struct({
  ...LibrarySkill.fields,
  files: Schema.optional(Schema.Array(LibrarySkillFile).check(Schema.isMaxLength(64))),
});
export type LibrarySkillSaveInput = typeof LibrarySkillSaveInput.Type;

export const LibrarySkillRemoveInput = Schema.Struct({ name: LibrarySkillName });

export class LibrarySkillError extends Schema.TaggedError<LibrarySkillError>()(
  "LibrarySkillError",
  { operation: Schema.String, cause: Schema.optional(Schema.Defect()) },
) {
  override get message() {
    return `The skill library could not ${this.operation}.`;
  }
}
