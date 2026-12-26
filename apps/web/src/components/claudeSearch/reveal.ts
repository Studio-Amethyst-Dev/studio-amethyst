/** Scrolls a thread's timeline to a message, now or once that thread is on screen. */
type Scroll = (messageId: string) => boolean;

const PENDING_MS = 10_000;

const timelines = new Map<string, Scroll>();
let pending: {
  readonly threadKey: string;
  readonly messageId: string;
  readonly until: number;
} | null = null;

/** A short violet glow once the row is mounted. */
function glow(messageId: string, attempt = 0) {
  const row = document.querySelector(`[data-message-id="${CSS.escape(messageId)}"]`);
  if (!row) {
    if (attempt < 20) window.setTimeout(() => glow(messageId, attempt + 1), 100);
    return;
  }
  row.setAttribute("data-message-halo", "");
  window.setTimeout(() => row.removeAttribute("data-message-halo"), 1_800);
}

function deliver() {
  if (!pending) return;
  if (Date.now() > pending.until) {
    pending = null;
    return;
  }
  const { threadKey, messageId } = pending;
  if (timelines.get(threadKey)?.(messageId)) {
    pending = null;
    glow(messageId);
  }
}

export function revealMessage(threadKey: string, messageId: string): void {
  pending = { threadKey, messageId, until: Date.now() + PENDING_MS };
  deliver();
}

/** A timeline offers itself for as long as it holds these rows. */
export function registerTimeline(threadKey: string, scroll: Scroll): () => void {
  timelines.set(threadKey, scroll);
  deliver();
  return () => {
    if (timelines.get(threadKey) === scroll) timelines.delete(threadKey);
  };
}
