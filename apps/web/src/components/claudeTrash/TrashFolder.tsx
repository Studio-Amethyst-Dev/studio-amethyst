import { useGT } from "gt-react";
import { ChevronRightIcon, Trash2Icon, Undo2Icon } from "lucide-react";
import { useState } from "react";

import { DAY_MS, removeFromTrash, requestDelete, useTrash } from "../../trashStore";
import { useStudioSettings } from "../claudeSettings/studioSettings";
import { Button } from "../ui/button";

/** The "Recently deleted" folder under T3 Code's sidebar; the Studio one has its own section. */
export function TrashFolder() {
  const gt = useGT();
  const items = useTrash();
  const [open, setOpen] = useState(false);

  return (
    <div data-feature="trash" className="border-t px-1 py-1">
      <Button
        type="button"
        size="xs"
        variant="ghost"
        className="w-full justify-start"
        data-tip={gt`Recently deleted`}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <ChevronRightIcon aria-hidden className={open ? "size-3 rotate-90" : "size-3"} />
        <Trash2Icon aria-hidden className="size-3.5" />
        <span className="truncate">{gt`Recently deleted`}</span>
        <span className="ml-auto text-3xs opacity-70">{items.length}</span>
      </Button>
      {open ? <TrashItems /> : null}
    </div>
  );
}

/** What is in the trash, with the ways out of it. Mounted when its folder opens. */
export function TrashItems() {
  const gt = useGT();
  const items = useTrash();
  const { trashDays } = useStudioSettings();
  // Read when the folder opens, so the countdown does not need a timer.
  const [now] = useState(() => Date.now());
  const restore = gt`Restore`;
  const erase = gt`Delete permanently`;

  return (
    <div className="max-h-52 overflow-y-auto px-1">
      {items.length === 0 ? (
        <p className="px-2 py-1 text-muted-foreground text-xs">{gt`The trash is empty.`}</p>
      ) : (
        <Button
          type="button"
          size="xs"
          variant="destructive-outline"
          className="my-1 w-full"
          data-tip={gt`Empty the trash`}
          onClick={() => requestDelete(items)}
        >
          {gt`Empty the trash`}
        </Button>
      )}
      {items.map((item) => {
        const days = Math.max(0, Math.ceil((item.deletedAt + trashDays * DAY_MS - now) / DAY_MS));
        return (
          <div key={item.key} className="flex items-center gap-1 py-1">
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs">{item.title}</div>
              <div className="truncate text-3xs text-muted-foreground">
                {gt`Deleted ${{ date: new Date(item.deletedAt).toLocaleDateString() }} · ${{ days }} d left`}
              </div>
            </div>
            <Button
              type="button"
              size="icon-xs"
              variant="ghost"
              data-tip={restore}
              aria-label={restore}
              onClick={() => removeFromTrash([item.key])}
            >
              <Undo2Icon />
            </Button>
            <Button
              type="button"
              size="icon-xs"
              variant="ghost"
              data-tip={erase}
              aria-label={erase}
              onClick={() => requestDelete([item])}
            >
              <Trash2Icon className="text-destructive-foreground" />
            </Button>
          </div>
        );
      })}
    </div>
  );
}
