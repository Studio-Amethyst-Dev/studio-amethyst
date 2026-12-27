import * as Schema from "effect/Schema";
import { useGT } from "gt-react";

import { isElectron } from "../../env";
import { useLocalStorage } from "../../hooks/useLocalStorage";
import ThreadSidebar from "../Sidebar";
import { SidebarChromeFooter, SidebarChromeHeader } from "../sidebar/SidebarChrome";
import type { SidebarRouteReveal } from "../sidebar/routeReveal";
import { RelaunchBanner } from "../claudeMods/Relaunch";
import { applyStartupInterface } from "../claudeStartup/launch";
import { TrashFolder } from "../claudeTrash/TrashFolder";
import { Button } from "../ui/button";
import { ClaudeSidebar } from "./ClaudeSidebar";

const View = Schema.Literals(["t3", "studio"]);

// Before the first render, which reads the sidebar in use.
applyStartupInterface();

/**
 * T3 Code's own sidebar beside the studio one. The native list stays mounted while hidden,
 * because it owns the thread shortcuts.
 */
export function StudioSidebar({ routeReveal }: { readonly routeReveal: SidebarRouteReveal }) {
  const gt = useGT();
  const [view, setView] = useLocalStorage("t3code:sidebar-view", "t3", View);
  return (
    <>
      <div className="contents" hidden={view !== "t3"}>
        <ThreadSidebar routeReveal={routeReveal} />
      </div>
      {view === "studio" ? (
        <>
          <SidebarChromeHeader isElectron={isElectron} />
          <div className="min-h-0 flex-1 overflow-y-auto">
            <ClaudeSidebar />
          </div>
          <SidebarChromeFooter isElectron={isElectron} />
        </>
      ) : null}
      <TrashFolder />
      <RelaunchBanner className="mx-1 mb-1" />
      <div
        role="group"
        aria-label={gt`Sidebar`}
        data-feature="sidebar-switch"
        className="flex gap-1 border-t p-1"
      >
        {(["t3", "studio"] as const).map((entry) => (
          <Button
            key={entry}
            type="button"
            size="xs"
            variant={view === entry ? "secondary" : "ghost"}
            data-tip={gt`Switch sidebar`}
            aria-pressed={view === entry}
            className="flex-1"
            onClick={() => setView(entry)}
          >
            {/* oxlint-disable-next-line t3code/no-untranslated-copy -- product names */}
            {entry === "t3" ? "T3 Code" : "Studio Amethyst"}
          </Button>
        ))}
      </div>
    </>
  );
}
