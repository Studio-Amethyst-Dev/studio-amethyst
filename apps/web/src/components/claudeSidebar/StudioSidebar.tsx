import * as Schema from "effect/Schema";
import { useGT } from "gt-react";

import { AmethystLogo, StudioWordmark } from "../StudioBrand";
import { isElectron } from "../../env";
import { useLocalStorage } from "../../hooks/useLocalStorage";
import ThreadSidebar from "../Sidebar";
import {
  SidebarChromeFooter,
  SidebarChromeHeader,
  SidebarFooterLeadContext,
} from "../sidebar/SidebarChrome";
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
  const viewSwitch = (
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
          {entry === "t3" ? (
            "T3 Code"
          ) : (
            <>
              <AmethystLogo className="size-4" />
              <StudioWordmark className="text-sm" />
            </>
          )}
        </Button>
      ))}
    </div>
  );
  return (
    <>
      <div className="contents" hidden={view !== "t3"}>
        {/* Only the visible sidebar gets the switch, so it exists once in the page. */}
        <SidebarFooterLeadContext value={view === "t3" ? viewSwitch : null}>
          <ThreadSidebar routeReveal={routeReveal} />
        </SidebarFooterLeadContext>
      </div>
      {view === "studio" ? (
        <>
          <SidebarChromeHeader isElectron={isElectron} />
          <div className="min-h-0 flex-1 overflow-y-auto">
            <ClaudeSidebar />
          </div>
          <SidebarFooterLeadContext value={viewSwitch}>
            <SidebarChromeFooter isElectron={isElectron} />
          </SidebarFooterLeadContext>
        </>
      ) : null}
      {view === "t3" ? <TrashFolder /> : null}
      <RelaunchBanner className="mx-1 mb-1" />
    </>
  );
}
