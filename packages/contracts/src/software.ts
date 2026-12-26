import * as Schema from "effect/Schema";

import { TrimmedNonEmptyString } from "./baseSchemas.ts";

export const SoftwareCheckDetails = Schema.Struct({
  checkedPath: Schema.String,
  /** The CLI-Anything command that ran, or null when the check stopped before one. */
  command: Schema.NullOr(Schema.String),
  exitCode: Schema.NullOr(Schema.Number),
  stdout: Schema.String,
  stderr: Schema.String,
});
export type SoftwareCheckDetails = typeof SoftwareCheckDetails.Type;

export const SoftwareConnection = Schema.Struct({
  id: TrimmedNonEmptyString,
  name: TrimmedNonEmptyString,
  path: TrimmedNonEmptyString,
  status: Schema.Literals(["ready", "problem"]),
  /** Plain English: why it does not work, or that it does. */
  explanation: Schema.String,
  details: SoftwareCheckDetails,
  checkedAt: Schema.String,
});
export type SoftwareConnection = typeof SoftwareConnection.Type;

export const SoftwareLogEntry = Schema.Struct({
  at: Schema.String,
  level: Schema.Literals(["success", "warning", "error"]),
  action: Schema.Literals(["connect", "test", "remove"]),
  software: Schema.String,
  message: Schema.String,
  details: Schema.optional(SoftwareCheckDetails),
});
export type SoftwareLogEntry = typeof SoftwareLogEntry.Type;

export const SoftwareSnapshot = Schema.Struct({
  items: Schema.Array(SoftwareConnection),
  /** Newest first. */
  logs: Schema.Array(SoftwareLogEntry),
});
export type SoftwareSnapshot = typeof SoftwareSnapshot.Type;

/** Names one log entry; without it the whole history goes. */
export const SoftwareRemoveLogsInput = Schema.Struct({
  entry: Schema.optional(
    Schema.Struct({
      at: Schema.String,
      software: Schema.String,
      action: SoftwareLogEntry.fields.action,
    }),
  ),
});
export type SoftwareRemoveLogsInput = typeof SoftwareRemoveLogsInput.Type;

export const SoftwareConnectInput = Schema.Struct({
  /** Present to change an entry that is already listed. */
  id: Schema.optional(TrimmedNonEmptyString),
  name: TrimmedNonEmptyString.check(Schema.isMaxLength(100)),
  path: TrimmedNonEmptyString.check(Schema.isMaxLength(4096)),
});
export type SoftwareConnectInput = typeof SoftwareConnectInput.Type;

export const SoftwareIdInput = Schema.Struct({ id: TrimmedNonEmptyString });

export const SoftwareConnectResult = Schema.Struct({
  /** True when the software and its CLI-Anything bridge both work. */
  connected: Schema.Boolean,
  explanation: Schema.String,
  snapshot: SoftwareSnapshot,
});
export type SoftwareConnectResult = typeof SoftwareConnectResult.Type;

export class SoftwareError extends Schema.TaggedError<SoftwareError>()("SoftwareError", {
  operation: Schema.String,
  cause: Schema.optional(Schema.Defect()),
}) {
  override get message() {
    return `Connected software could not ${this.operation}.`;
  }
}
