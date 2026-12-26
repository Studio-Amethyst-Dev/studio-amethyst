import * as Schema from "effect/Schema";

import { useLocalStorage } from "../../hooks/useLocalStorage";

export const MAX_RECENT_MODELS = 3;

const RecentModels = Schema.Array(
  Schema.Struct({ instanceId: Schema.String, model: Schema.String }),
);
const NO_MODELS: typeof RecentModels.Type = [];

export function useRecentModels() {
  const [recents, setRecents] = useLocalStorage("t3code:recent-models:v1", NO_MODELS, RecentModels);
  const remember = (instanceId: string, model: string) =>
    setRecents((current) =>
      [
        { instanceId, model },
        ...current.filter((entry) => entry.instanceId !== instanceId || entry.model !== model),
      ].slice(0, MAX_RECENT_MODELS),
    );
  return [recents, remember] as const;
}
