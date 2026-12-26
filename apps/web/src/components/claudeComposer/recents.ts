import * as Schema from "effect/Schema";

import { useLocalStorage } from "../../hooks/useLocalStorage";
import { useStudioSettings } from "../claudeSettings/studioSettings";

/** The most the Studio settings can ask to show. */
export const MAX_RECENT_MODELS = 10;

const RecentModels = Schema.Array(
  Schema.Struct({ instanceId: Schema.String, model: Schema.String }),
);
const NO_MODELS: typeof RecentModels.Type = [];

export function useRecentModels() {
  const [recents, setRecents] = useLocalStorage("t3code:recent-models:v1", NO_MODELS, RecentModels);
  const { recentModels } = useStudioSettings();
  const remember = (instanceId: string, model: string) =>
    setRecents((current) =>
      [
        { instanceId, model },
        ...current.filter((entry) => entry.instanceId !== instanceId || entry.model !== model),
      ].slice(0, MAX_RECENT_MODELS),
    );
  return [recents.slice(0, recentModels), remember] as const;
}
