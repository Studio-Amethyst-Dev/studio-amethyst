import { useGT } from "gt-react";
import { type ComponentType, useState } from "react";

import { RenderErrorBoundary } from "../RenderErrorBoundary";
import { Button } from "../ui/button";

function ModuleFailed(props: { readonly floating: boolean; readonly onReset: () => void }) {
  const gt = useGT();
  return (
    <span
      role="alert"
      data-studio-module-error=""
      className={`pointer-events-auto inline-flex max-w-full flex-wrap items-center gap-2 rounded-lg border border-destructive/50 bg-card px-2 py-1 text-xs ${
        props.floating ? "fixed bottom-3 left-3 z-[2000] shadow-lg" : ""
      }`}
    >
      {gt`This Studio module stopped.`}
      <Button type="button" size="xs" variant="outline" onClick={props.onReset}>
        {gt`Reset this module`}
      </Button>
    </span>
  );
}

/**
 * Keeps a failing Studio module from taking the discussion or the window with it.
 * `floating` is for hosts that have no place of their own in the layout.
 */
export function studioModule<Props extends object>(
  Module: ComponentType<Props>,
  options?: { readonly floating: boolean },
) {
  return function StudioModule(props: Props) {
    const [attempt, setAttempt] = useState(0);
    return (
      <RenderErrorBoundary
        resetKeys={[attempt]}
        fallback={
          <ModuleFailed
            floating={options?.floating ?? false}
            onReset={() => setAttempt((count) => count + 1)}
          />
        }
      >
        <Module {...props} />
      </RenderErrorBoundary>
    );
  };
}
