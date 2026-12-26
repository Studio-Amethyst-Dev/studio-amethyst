import { studioModule } from "../claudeNotice/StudioErrorBoundary";
import { useAtomValue } from "@effect/atom-react";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { createModelSelection } from "@t3tools/shared/model";
import { useLocation, useParams, useRouter } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { useEffect, useRef, useState } from "react";

import { type DraftId, useComposerDraftStore } from "../../composerDraftStore";
import { deriveProviderInstanceEntries } from "../../providerInstances";
import { primaryServerProvidersAtom } from "../../state/server";
import { readStudioSettings } from "../claudeSettings/studioSettings";
import { Button } from "../ui/button";
import { Dialog, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "../ui/dialog";
import { AccountModelPicker, type PickedModel } from "./AccountModelPicker";
import { isLaunch } from "./launch";

const LAST_DISCUSSION_KEY = "t3code:last-discussion";

function lastDiscussion(): string | null {
  try {
    return window.localStorage.getItem(LAST_DISCUSSION_KEY);
  } catch {
    return null;
  }
}

/** Applies the launch choices of the Studio settings, once per window. */
function StudioStartupModule() {
  const gt = useGT();
  const router = useRouter();
  const pathname = useLocation({ select: (location) => location.pathname });
  const params = useParams({ strict: false }) as {
    readonly environmentId?: string;
    readonly threadId?: string;
    readonly draftId?: string;
  };
  const inDiscussion = Boolean(params.environmentId && params.threadId);
  const entries = deriveProviderInstanceEntries(useAtomValue(primaryServerProvidersAtom));
  const [launch] = useState(() => (isLaunch() ? readStudioSettings() : null));
  const [asking, setAsking] = useState(launch?.startupModel === "ask");
  const [picked, setPicked] = useState<PickedModel>(() => ({
    instanceId: launch?.fixedInstanceId ?? "",
    model: launch?.fixedModel ?? "",
  }));
  const [wanted, setWanted] = useState<PickedModel | null>(
    launch?.startupModel === "fixed" && launch.fixedModel ? picked : null,
  );
  const appliedDraft = useRef<string | null>(null);
  const moved = useRef(false);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- moves to the page chosen for launch, once, before the home page starts a draft
  useEffect(() => {
    if (moved.current || launch === null) return;
    moved.current = true;
    // Only the home page and conversations are replaced; pairing or settings links are kept.
    if (launch.startupScreen === "new" && (inDiscussion || params.draftId)) {
      void router.navigate({ to: "/", replace: true });
    }
    const last = lastDiscussion();
    if (launch.startupScreen === "last" && (pathname === "/" || params.draftId) && last) {
      router.history.replace(last);
    }
  }, [launch, pathname, inDiscussion, params.draftId, router]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- remembers the discussion on screen for the next launch
  useEffect(() => {
    if (!inDiscussion) return;
    try {
      window.localStorage.setItem(LAST_DISCUSSION_KEY, pathname);
    } catch {
      // Without storage the next launch opens what T3 Code opens.
    }
  }, [inDiscussion, pathname]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- writes the launch model into the composer store, and into the first draft opened
  useEffect(() => {
    if (wanted === null) return;
    const selection = createModelSelection(
      ProviderInstanceId.make(wanted.instanceId),
      wanted.model,
    );
    const store = useComposerDraftStore.getState();
    store.setStickyModelSelection(selection);
    if (params.draftId && appliedDraft.current === null) {
      appliedDraft.current = params.draftId;
      store.setModelSelection(params.draftId as DraftId, selection, { explicit: true });
    }
  }, [wanted, params.draftId]);

  return (
    <Dialog open={asking && entries.length > 0 && pathname !== "/welcome"} onOpenChange={setAsking}>
      <DialogPopup className="max-w-md">
        <DialogHeader>
          <DialogTitle>{gt`Which agent for this session?`}</DialogTitle>
        </DialogHeader>
        <DialogPanel>
          <div className="flex flex-col gap-3 text-sm">
            <AccountModelPicker entries={entries} value={picked} onChange={setPicked} />
            <div className="flex justify-end gap-2">
              <Button type="button" size="sm" variant="ghost" onClick={() => setAsking(false)}>
                {gt`Keep the last one used`}
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={!picked.model}
                onClick={() => {
                  setWanted(picked);
                  setAsking(false);
                }}
              >
                {gt`Use this model`}
              </Button>
            </div>
          </div>
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}

export const StudioStartup = studioModule("StudioStartup", StudioStartupModule, { floating: true });
