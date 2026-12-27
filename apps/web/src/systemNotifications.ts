/**
 * One OS notification, from the Windows host's own process when there is one and the web API
 * otherwise. The result behaves like the parts of `Notification` the app uses.
 */
interface Options {
  readonly body: string;
  readonly tag: string;
  readonly actionLabel?: string;
  readonly badge?: string;
  readonly persistent?: boolean;
}

const MAX_OPEN = 50;
const open = new Map<string, EventTarget>();
let listening = false;

function nativeBridge() {
  const bridge = window.desktopBridge;
  return bridge?.showNotification && bridge.getClientPlatform() === "win32" ? bridge : null;
}

export function canShowSystemNotifications(): boolean {
  if (nativeBridge()) return true;
  return typeof Notification !== "undefined" && Notification.permission === "granted";
}

export function showSystemNotification(
  title: string,
  { body, tag, actionLabel, badge, persistent }: Options,
): EventTarget & { close: () => void } {
  const bridge = nativeBridge();
  if (!bridge) {
    return new Notification(title, {
      body,
      tag,
      silent: true,
      ...(persistent ? { requireInteraction: true } : {}),
    });
  }
  if (!listening) {
    listening = true;
    bridge.onNotificationActivated?.((id) => open.get(id)?.dispatchEvent(new Event("click")));
  }
  const notification = Object.assign(new EventTarget(), {
    close: () => {
      if (open.get(tag) !== notification) return;
      open.delete(tag);
      void bridge.closeNotification?.(tag).catch(() => undefined);
    },
  });
  open.set(tag, notification);
  const [oldest] = open.keys();
  if (open.size > MAX_OPEN && oldest !== undefined) open.delete(oldest);
  void bridge
    .showNotification?.({
      id: tag,
      title: title.slice(0, 1024),
      body: body.slice(0, 1024),
      ...(actionLabel === undefined ? {} : { actionLabel }),
      ...(badge === undefined ? {} : { badge }),
      ...(persistent === undefined ? {} : { persistent }),
    })
    .catch(() => undefined);
  return notification;
}
