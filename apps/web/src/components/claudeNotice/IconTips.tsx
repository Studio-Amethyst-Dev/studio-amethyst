import { studioModule } from "./StudioErrorBoundary";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

interface Tip {
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly below: boolean;
}

/** The short name of whichever icon button, marked with `data-tip`, is under the pointer. */
function IconTipsModule() {
  const [tip, setTip] = useState<Tip | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- follows the document's pointer and focus events while mounted
  useEffect(() => {
    let shown: Element | null = null;
    const show = (event: Event) => {
      const target = event.target instanceof Element ? event.target.closest("[data-tip]") : null;
      if (target === shown) return;
      shown = target;
      const text = target?.getAttribute("data-tip");
      if (!target || !text) return setTip(null);
      const box = target.getBoundingClientRect();
      const below = box.top < 40;
      // Half of the widest a tip can be, so a long one stays inside the window.
      const half = Math.min(text.length * 3.5 + 16, 168);
      setTip({
        text,
        x: Math.min(Math.max(box.left + box.width / 2, half), window.innerWidth - half),
        y: below ? box.bottom + 6 : box.top - 6,
        below,
      });
    };
    const hide = () => {
      shown = null;
      setTip(null);
    };
    const listeners = [
      ["pointerover", show],
      ["focusin", show],
      ["focusout", hide],
      ["pointerdown", hide],
      ["keydown", hide],
      ["scroll", hide],
    ] as const;
    for (const [type, listener] of listeners) document.addEventListener(type, listener, true);
    return () => {
      for (const [type, listener] of listeners) document.removeEventListener(type, listener, true);
    };
  }, []);
  return tip
    ? createPortal(
        <div
          role="tooltip"
          data-icon-tip=""
          className="pointer-events-none fixed z-[2000] w-max max-w-80 whitespace-normal break-words rounded-md border border-primary/50 bg-popover px-2 py-1 text-popover-foreground text-xs shadow-lg"
          style={{
            left: tip.x,
            top: tip.y,
            transform: `translate(-50%, ${tip.below ? "0" : "-100%"})`,
          }}
        >
          {tip.text}
        </div>,
        document.body,
      )
    : null;
}

export const IconTips = studioModule("IconTips", IconTipsModule, { floating: true });
