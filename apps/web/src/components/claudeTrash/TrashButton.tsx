import { useGT } from "gt-react";
import { Trash2Icon } from "lucide-react";

import { requestDelete, type TrashTarget } from "../../trashStore";
import { cn } from "~/lib/utils";

/** The hover bin of a sidebar row. It never opens or drags the row it sits on. */
export function TrashButton(props: {
  readonly targets: ReadonlyArray<TrashTarget>;
  readonly className?: string;
}) {
  const gt = useGT();
  const label = gt`Delete`;
  return (
    <button
      type="button"
      data-tip={label}
      aria-label={label}
      className={cn(
        "inline-flex shrink-0 cursor-pointer items-center justify-center rounded-md p-1 text-muted-foreground hover:text-destructive-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
        props.className,
      )}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        requestDelete(props.targets);
      }}
    >
      <Trash2Icon aria-hidden className="size-3.5" />
    </button>
  );
}
