import { useGT } from "gt-react";
import { CircleArrowUpIcon } from "lucide-react";

import { SidebarMenuButton, SidebarMenuItem } from "../ui/sidebar";
import { openUpdatesPanel, pendingUpdates, useUpdates } from "./store";

/** The update icon of the sidebar, with the number of updates that are not installed. */
export function UpdatesButton() {
  const gt = useGT();
  const count = useUpdates((state) => pendingUpdates(state.status).length);
  const label = count === 0 ? gt`Updates` : gt`Updates waiting: ${{ waiting: count }}`;
  return (
    <SidebarMenuItem className="relative shrink-0">
      <SidebarMenuButton
        size="icon"
        aria-label={label}
        data-tip={label}
        data-feature="updates-button"
        onClick={openUpdatesPanel}
      >
        <CircleArrowUpIcon />
      </SidebarMenuButton>
      {count > 0 ? (
        <span className="pointer-events-none absolute -top-1 -right-1 min-w-4 rounded-full bg-primary px-1 text-center text-3xs text-primary-foreground leading-4">
          {count}
        </span>
      ) : null}
    </SidebarMenuItem>
  );
}
