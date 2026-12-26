import { readStudioSettings } from "./studioSettings";

const FRAME_ID = "studio-spotlight";
const WAIT_MS = 4_000;

const visible = (selector: string) =>
  [...document.querySelectorAll<HTMLElement>(selector)].find((element) => {
    const rect = element.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  });

/** Resolves once the screen being opened has drawn the element, or null after a few seconds. */
export function waitForElement(selector: string, timeoutMs = WAIT_MS): Promise<HTMLElement | null> {
  const found = visible(selector);
  if (found) return Promise.resolve(found);
  return new Promise((resolve) => {
    const finish = (element: HTMLElement | null) => {
      observer.disconnect();
      window.clearTimeout(timer);
      resolve(element);
    };
    const observer = new MutationObserver(() => {
      const element = visible(selector);
      if (element) finish(element);
    });
    observer.observe(document.body, { childList: true, subtree: true, attributes: true });
    const timer = window.setTimeout(() => finish(null), timeoutMs);
  });
}

/** A lit frame around one feature for the chosen time, then it fades out. */
export function spotlight(element: HTMLElement): void {
  document.getElementById(FRAME_ID)?.remove();
  const { highlightColor: color, highlightSeconds } = readStudioSettings();
  element.scrollIntoView({ block: "nearest", inline: "nearest" });
  const frame = document.createElement("div");
  frame.id = FRAME_ID;
  frame.setAttribute("aria-hidden", "true");
  Object.assign(frame.style, {
    position: "fixed",
    zIndex: "200",
    pointerEvents: "none",
    borderRadius: "10px",
    border: `3px solid ${color}`,
    boxShadow: `0 0 18px 4px ${color}, inset 0 0 12px ${color}`,
  });
  // Follows the element while its drawer slides in.
  const place = () => {
    const rect = element.getBoundingClientRect();
    Object.assign(frame.style, {
      left: `${rect.left - 5}px`,
      top: `${rect.top - 5}px`,
      width: `${rect.width + 10}px`,
      height: `${rect.height + 10}px`,
    });
  };
  place();
  document.body.append(frame);
  const follow = window.setInterval(place, 250);
  const total = highlightSeconds * 1000;
  const fade = Math.min(600, total / 3);
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!still) {
    frame.animate([{ opacity: 0.35 }, { opacity: 1 }], {
      duration: 500,
      iterations: Math.max(1, Math.round((total - fade) / 500)),
      direction: "alternate",
    });
  }
  window.setTimeout(() => {
    frame.animate([{ opacity: 1 }, { opacity: 0 }], { duration: fade, fill: "forwards" });
    window.setTimeout(() => {
      window.clearInterval(follow);
      frame.remove();
    }, fade);
  }, total - fade);
}
