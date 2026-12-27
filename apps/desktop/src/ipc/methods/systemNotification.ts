// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/global-timers-in-effect -- The balloon is a detached PowerShell process with its own deadline, started from Electron's events.
import * as NodeChildProcess from "node:child_process";

import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Electron from "electron";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import * as DesktopEnvironment from "../../app/DesktopEnvironment.ts";
import * as ElectronApp from "../../electron/ElectronApp.ts";
import * as ElectronWindow from "../../electron/ElectronWindow.ts";
import * as DesktopIpc from "../DesktopIpc.ts";
import {
  CLOSE_NOTIFICATION_CHANNEL,
  NOTIFICATION_ACTIVATED_CHANNEL,
  SHOW_NOTIFICATION_CHANNEL,
} from "../channels.ts";

const Id = Schema.String.check(Schema.isMaxLength(128));
const Text = Schema.String.check(Schema.isMaxLength(1024));
const SystemNotification = Schema.Struct({
  id: Id,
  title: Text,
  body: Text,
  actionLabel: Schema.optional(Text),
  /** Taskbar overlay for an alert no thread badge counts. */
  badge: Schema.optional(Schema.String.check(Schema.isMaxLength(16_384))),
  persistent: Schema.optional(Schema.Boolean),
});

/** A tray balloon, for when Windows will not show the toast. Text travels in the environment. */
const BALLOON_SCRIPT = `
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$tray = New-Object System.Windows.Forms.NotifyIcon
if (Test-Path $env:SA_ICON) { $tray.Icon = New-Object System.Drawing.Icon($env:SA_ICON) }
else { $tray.Icon = [System.Drawing.SystemIcons]::Information }
$tray.Text = 'Studio Amethyst'
$tray.BalloonTipTitle = 'Studio Amethyst'
$tray.BalloonTipText = $env:SA_TEXT
$script:done = $false
$tray.add_BalloonTipClicked({ [Console]::Out.WriteLine('clicked'); $script:done = $true })
$tray.add_BalloonTipClosed({ $script:done = $true })
$tray.Visible = $true
$tray.ShowBalloonTip(7000)
$end = (Get-Date).AddSeconds(12)
while (-not $script:done -and (Get-Date) -lt $end) {
  [System.Windows.Forms.Application]::DoEvents()
  Start-Sleep -Milliseconds 100
}
$tray.Dispose()
`;
/** How long a toast has to report that it was shown before the balloon takes over. */
const TOAST_WAIT_MS = 3000;

/** Native Windows toasts, with the taskbar flash that goes with them. */
export const installSystemNotifications = Effect.fn("desktop.ipc.installSystemNotifications")(
  function* () {
    const ipc = yield* DesktopIpc.DesktopIpc;
    const app = yield* ElectronApp.ElectronApp;
    const electronWindow = yield* ElectronWindow.ElectronWindow;
    const environment = yield* DesktopEnvironment.DesktopEnvironment;
    const hostEnvironment = yield* HostProcess.Environment;
    const iconPath = environment.path.join(environment.rootDir, "apps/desktop/build/icon.ico");
    const context = yield* Effect.context<never>();
    const runPromise = Effect.runPromiseWith(context);
    // Held here: a collected notification loses its click.
    const shown = new Map<string, Electron.Notification>();
    const balloons = new Map<string, NodeChildProcess.ChildProcess>();
    const timers = new Map<string, NodeJS.Timeout>();
    const settle = (id: string) => {
      clearTimeout(timers.get(id));
      timers.delete(id);
    };
    const showBalloon = (id: string, text: string, onClick: () => void) => {
      settle(id);
      if (environment.platform !== "win32") return;
      balloons.get(id)?.kill();
      const child = NodeChildProcess.spawn(
        "powershell.exe",
        [
          "-NoProfile",
          "-NonInteractive",
          "-STA",
          "-EncodedCommand",
          Buffer.from(BALLOON_SCRIPT, "utf16le").toString("base64"),
        ],
        {
          windowsHide: true,
          stdio: ["ignore", "pipe", "ignore"],
          env: { ...hostEnvironment, SA_ICON: iconPath, SA_TEXT: text },
        },
      );
      balloons.set(id, child);
      child.stdout?.on("data", (data) => {
        if (String(data).includes("clicked")) onClick();
      });
      child.on("error", () => balloons.delete(id));
      child.on("exit", () => {
        if (balloons.get(id) === child) balloons.delete(id);
      });
    };

    yield* ipc.handle(
      DesktopIpc.makeIpcMethod({
        channel: SHOW_NOTIFICATION_CHANNEL,
        payload: SystemNotification,
        result: Schema.Boolean,
        handler: Effect.fn("desktop.ipc.showNotification")(function* (input, event) {
          if (event === undefined) return false;
          const supported = Electron.Notification.isSupported();
          if (!supported && environment.platform !== "win32") return false;
          const senderId = event.sender.id;
          const main = yield* electronWindow.main;
          const icon = environment.platform === "win32" ? iconPath : undefined;
          const notification = new Electron.Notification({
            title: input.title,
            body: input.body,
            ...(icon === undefined ? {} : { icon }),
            silent: true,
            timeoutType: input.persistent ? "never" : "default",
            ...(input.actionLabel
              ? { actions: [{ type: "button" as const, text: input.actionLabel }] }
              : {}),
          });
          const activate = () => {
            settle(input.id);
            shown.delete(input.id);
            const sender = Electron.webContents.fromId(senderId);
            if (!sender || sender.isDestroyed()) return;
            const window = Electron.BrowserWindow.fromWebContents(sender);
            if (window) void runPromise(electronWindow.reveal(window)).catch(() => undefined);
            sender.send(NOTIFICATION_ACTIVATED_CHANNEL, input.id);
          };
          shown.get(input.id)?.close();
          shown.set(input.id, notification);
          notification.on("click", activate);
          notification.on("action", activate);
          const fallBack = () =>
            showBalloon(input.id, `${input.title}\n${input.body}`.slice(0, 250), activate);
          notification.on("show", () => settle(input.id));
          notification.on("failed", (_event, error) => {
            shown.delete(input.id);
            Effect.runSyncWith(context)(Effect.logWarning("Could not show notification", error));
            fallBack();
          });
          settle(input.id);
          if (supported) {
            timers.set(input.id, setTimeout(fallBack, TOAST_WAIT_MS));
            notification.show();
          } else {
            fallBack();
          }
          if (main._tag === "Some" && !Electron.BrowserWindow.getFocusedWindow()) {
            main.value.flashFrame(true);
            if (input.badge) {
              main.value.setOverlayIcon(
                Electron.nativeImage.createFromDataURL(input.badge),
                input.title,
              );
            }
          }
          return true;
        }),
      }),
    );
    yield* ipc.handle(
      DesktopIpc.makeIpcMethod({
        channel: CLOSE_NOTIFICATION_CHANNEL,
        payload: Id,
        result: Schema.Void,
        handler: (id) =>
          Effect.sync(() => {
            settle(id);
            shown.get(id)?.close();
            shown.delete(id);
            balloons.get(id)?.kill();
            balloons.delete(id);
          }),
      }),
    );
    // The overlay itself is cleared by the notification badge's own focus listener.
    yield* app.on("browser-window-focus", () => {
      for (const window of Electron.BrowserWindow.getAllWindows()) {
        if (!window.isDestroyed()) window.flashFrame(false);
      }
    });
  },
);
