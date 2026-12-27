import { SettingsIcon } from "lucide-react";

import { AmethystLogo } from "../StudioBrand";
import { cn } from "../../lib/utils";

/** The amethyst with a gear badge in its upper right corner. */
export function AmethystSettingsIcon({ className }: { readonly className?: string }) {
  return (
    <span aria-hidden className={cn("relative inline-flex size-5 shrink-0", className)}>
      <AmethystLogo className="size-full" />
      <span className="absolute -top-1 -right-1 flex size-3 items-center justify-center rounded-full bg-background ring-1 ring-background">
        <SettingsIcon className="size-2.5 text-foreground opacity-100" />
      </span>
    </span>
  );
}
