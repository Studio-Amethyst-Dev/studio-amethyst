import { useGT } from "gt-react";
import { BugIcon, LightbulbIcon } from "lucide-react";

import { LogsButton } from "../claudeLogs/LogsButton";
import { Button } from "../ui/button";
import { openBugReport, openFeatureRequest } from "./hub";

/** The idea and bug buttons around the log center's, at the top of the Studio sidebar. */
export function FeedbackIconRow() {
  const gt = useGT();
  const idea = gt`Suggest a feature`;
  const bug = gt`Report a bug`;
  return (
    <>
      <Button
        type="button"
        size="icon-xs"
        variant="ghost"
        data-tip={idea}
        aria-label={idea}
        data-feature="feature-request"
        onClick={openFeatureRequest}
      >
        <LightbulbIcon />
      </Button>
      <LogsButton size="icon-xs" />
      <Button
        type="button"
        size="icon-xs"
        variant="ghost"
        data-tip={bug}
        aria-label={bug}
        data-feature="bug-report"
        onClick={openBugReport}
      >
        <BugIcon />
      </Button>
    </>
  );
}

export function FeedbackButtons({ onOpen }: { readonly onOpen?: (() => void) | undefined }) {
  const gt = useGT();
  return (
    <div className="flex flex-wrap gap-1">
      <Button
        type="button"
        size="xs"
        variant="outline"
        className="min-w-0 flex-1"
        data-tip={gt`Report a problem`}
        data-feature="bug-report"
        onClick={() => {
          onOpen?.();
          openBugReport();
        }}
      >
        <BugIcon />
        <span className="truncate">{gt`Report a bug`}</span>
      </Button>
      <Button
        type="button"
        size="xs"
        variant="outline"
        className="min-w-0 flex-1"
        data-tip={gt`Share an idea`}
        data-feature="feature-request"
        onClick={() => {
          onOpen?.();
          openFeatureRequest();
        }}
      >
        <LightbulbIcon />
        <span className="truncate">{gt`Suggest a feature`}</span>
      </Button>
    </div>
  );
}
