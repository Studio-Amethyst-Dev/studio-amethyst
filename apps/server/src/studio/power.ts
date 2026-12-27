import { StudioError, type StudioPowerInput } from "@t3tools/contracts/studio";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

const SUSPEND =
  "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Application]::SetSuspendState('Suspend', $false, $false)";

const COMMANDS = {
  shutdown: ["shutdown", ["/s", "/t", "0"]],
  // Unlike `rundll32 powrprof.dll,SetSuspendState`, this sleeps even when hibernation is on.
  sleep: ["powershell", ["-NoProfile", "-NonInteractive", "-Command", SUSPEND]],
} as const;

export const studioPower = Effect.fn("studio.power")(function* ({ action }: StudioPowerInput) {
  if ((yield* HostProcess.Platform) !== "win32") {
    return yield* new StudioError({ detail: "Shutting down and sleep work on Windows only." });
  }
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const [command, args] = COMMANDS[action];
  // Detached: a sleeping computer must not hold the request open.
  yield* spawner
    .spawn(
      ChildProcess.make(command, args, {
        detached: true,
        stdin: "ignore",
        stdout: "ignore",
        stderr: "ignore",
      }),
    )
    .pipe(
      Effect.flatMap((handle) => handle.unref),
      Effect.asVoid,
      Effect.scoped,
      Effect.mapError(
        (cause) => new StudioError({ detail: `The computer could not be stopped: ${cause}` }),
      ),
    );
  return {};
});
