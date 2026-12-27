import { cn } from "../lib/utils";

/** The Studio Amethyst crystal. */
export function AmethystLogo({ className }: { readonly className?: string }) {
  return (
    <img
      src="/amethyst-logo.png"
      alt=""
      aria-hidden
      draggable={false}
      className={cn("max-h-[200px] max-w-[200px] shrink-0 object-contain", className)}
    />
  );
}

/** "Studio Amethyst" on one line. `className` sets the size of "Amethyst"; "Studio" follows it. */
export function StudioWordmark({
  className = "text-base",
  studioClassName,
}: {
  readonly className?: string;
  readonly studioClassName?: string | false;
}) {
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap", className)}>
      <span className={cn("studio-wordmark-studio", studioClassName)}>
        {/* oxlint-disable-next-line t3code/no-untranslated-copy -- product name */}
        {"Studio"}
      </span>{" "}
      <span className="studio-wordmark-amethyst">
        {/* oxlint-disable-next-line t3code/no-untranslated-copy -- product name */}
        {"Amethyst"}
      </span>
    </span>
  );
}

/** The stacked, staggered brand block of the start screens. */
export function StudioLockup({ className }: { readonly className?: string }) {
  return (
    <div
      // oxlint-disable-next-line t3code/no-untranslated-copy -- product name
      aria-label="Studio Amethyst"
      role="img"
      className={cn("flex shrink-0 select-none items-center justify-center gap-3", className)}
    >
      <AmethystLogo className="studio-lockup-logo size-20 sm:size-24" />
      <span className="flex flex-col studio-lockup-words items-start text-3xl sm:text-4xl">
        <span className="studio-wordmark-studio">
          {/* oxlint-disable-next-line t3code/no-untranslated-copy -- product name */}
          {"Studio"}
        </span>
        <span className="flex items-baseline">
          <span aria-hidden className="studio-wordmark-studio studio-lockup-indent">
            {/* oxlint-disable-next-line t3code/no-untranslated-copy -- product name */}
            {"Studio"}
          </span>
          <span className="studio-wordmark-amethyst">
            {/* oxlint-disable-next-line t3code/no-untranslated-copy -- product name */}
            {"Amethyst"}
          </span>
        </span>
      </span>
    </div>
  );
}
