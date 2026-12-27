import { useGT } from "gt-react";
import { BookOpenIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "../ui/button";
import { Dialog, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "../ui/dialog";
import { SkillsPanel } from "./SkillsPanel";

/** Opens the skills from the bar above the prompt. */
export function SkillsButton() {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        size="xs"
        variant="outline"
        data-tip={gt`Your skills`}
        data-feature="composer-skills"
        onClick={() => setOpen(true)}
      >
        <BookOpenIcon />
        {gt`Skills`}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogPopup className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{gt`Skills`}</DialogTitle>
          </DialogHeader>
          <DialogPanel>
            <div className="flex h-[min(34rem,70dvh)] flex-col">
              <SkillsPanel />
            </div>
          </DialogPanel>
        </DialogPopup>
      </Dialog>
    </>
  );
}
