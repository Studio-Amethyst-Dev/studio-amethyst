import { createFileRoute } from "@tanstack/react-router";
import { useGT } from "gt-react";

import { ModWorkshop } from "../components/claudeMods/ModWorkshop";
import { TabStrip } from "../components/claudeTabs/TabStrip";
import { SidebarInset } from "../components/ui/sidebar";
import { WorkspacePageContainer } from "../components/WorkspacePageContainer";
import { WorkspacePageHeader } from "../components/WorkspacePageHeader";
import { isElectron } from "../env";

function ModsRoute() {
  const gt = useGT();
  const { mod } = Route.useSearch();
  return (
    <SidebarInset className="h-dvh min-h-0 overflow-hidden overscroll-y-none">
      <div className="flex h-full min-h-0 w-full flex-col">
        <WorkspacePageHeader electron={isElectron} />
        <TabStrip kind="mods" environmentId="" id={mod ?? ""} />
        <div className="min-h-0 flex-1 overflow-y-auto">
          <WorkspacePageContainer width="expanded">
            <h1 className="font-semibold text-2xl">{gt`Mod Workshop`}</h1>
            <ModWorkshop key={mod ?? ""} selected={mod} />
          </WorkspacePageContainer>
        </div>
      </div>
    </SidebarInset>
  );
}

export const Route = createFileRoute("/_chat/mods")({
  validateSearch: (search: Record<string, unknown>): { readonly mod?: string } =>
    typeof search.mod === "string" ? { mod: search.mod } : {},
  component: ModsRoute,
});
