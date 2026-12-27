import { useGT } from "gt-react";
import { ScrollTextIcon } from "lucide-react";

import { logLevel, useLogStore } from "../../studioLogs";
import { Button } from "../ui/button";
import { openLogCenter } from "./hub";

export function LogsButton({ size = "icon-sm" }: { readonly size?: "icon-sm" | "icon-xs" }) {
  const gt = useGT();
  const { logs, seen } = useLogStore();
  const unread = logs.filter((log) => log.id > seen && logLevel(log) === "essential").length;
  const label = gt`Logs`;
  return (
    <span className="relative inline-flex shrink-0">
      <Button
        type="button"
        size={size}
        variant="ghost"
        data-tip={label}
        aria-label={label}
        data-feature="logs"
        onClick={() => openLogCenter()}
      >
        <ScrollTextIcon />
      </Button>
      {unread > 0 ? (
        <span className="pointer-events-none absolute -top-1 -right-1 min-w-4 rounded-full bg-destructive px-1 text-center text-3xs text-white leading-4">
          {unread > 99 ? "99+" : unread}
        </span>
      ) : null}
    </span>
  );
}
