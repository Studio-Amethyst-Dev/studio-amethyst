import * as Schema from "effect/Schema";
import { useGT } from "gt-react";
import { useEffect } from "react";

import { STUDIO_GITHUB_URL } from "../../branding";
import { useLocalStorage } from "../../hooks/useLocalStorage";
import { openExternalLink } from "../../openExternalLink";
import { studioModule } from "../claudeNotice/StudioErrorBoundary";
import { Button } from "../ui/button";
import { Dialog, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "../ui/dialog";
import { useOnboardingCompleted } from "./hub";

const HOUR = 3_600_000;
/** Cumulated use at which the star is asked for, one time each. */
const ASK_AT = [HOUR, 4 * HOUR, 6 * HOUR];
const TICK = 60_000;

const Star = Schema.Struct({
  usedMs: Schema.Number,
  asked: Schema.Number,
  done: Schema.Boolean,
});
const NEW: typeof Star.Type = { usedMs: 0, asked: 0, done: false };

function StarPromptModule() {
  const gt = useGT();
  const [star, setStar] = useLocalStorage("studioAmethyst.star", NEW, Star);
  const [welcomed] = useOnboardingCompleted();

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a clock: counts the minutes the window is visible
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      setStar((current) => ({ ...current, usedMs: current.usedMs + TICK }));
    }, TICK);
    return () => window.clearInterval(timer);
  }, [setStar]);

  const due = welcomed && !star.done && star.usedMs >= (ASK_AT[star.asked] ?? Infinity);
  const later = () => setStar((current) => ({ ...current, asked: current.asked + 1 }));
  const never = () => setStar((current) => ({ ...current, done: true }));

  return (
    <Dialog open={due} onOpenChange={(next) => !next && later()}>
      <DialogPopup className="max-w-md">
        <DialogHeader>
          <DialogTitle>{gt`Enjoying Studio Amethyst?`}</DialogTitle>
        </DialogHeader>
        <DialogPanel>
          <div className="flex flex-col gap-3 text-sm">
            <p>{gt`A star on GitHub helps the project a lot.`}</p>
            <div className="flex justify-end gap-2">
              {star.asked === ASK_AT.length - 1 ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  data-tip={gt`Don't show again`}
                  onClick={never}
                >
                  {gt`Don't show again`}
                </Button>
              ) : null}
              <Button
                type="button"
                size="sm"
                variant="outline"
                data-tip={gt`Later`}
                onClick={later}
              >
                {gt`Later`}
              </Button>
              <Button
                type="button"
                size="sm"
                data-tip={gt`Official GitHub`}
                onClick={() => {
                  never();
                  openExternalLink(STUDIO_GITHUB_URL);
                }}
              >
                {gt`Give a star ⭐`}
              </Button>
            </div>
          </div>
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}

export const StarPrompt = studioModule("StarPrompt", StarPromptModule, { floating: true });
