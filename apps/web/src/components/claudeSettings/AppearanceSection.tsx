import { useGT } from "gt-react";
import { useState } from "react";

import { Button } from "../ui/button";
import { toastManager } from "../ui/toast";
import { Group, Hint } from "./fields";
import {
  DEFAULT_THEME_COLORS,
  THEME_COLOR_KEYS,
  type ThemeColorKey,
  useStudioSettings,
  writeStudioSettings,
} from "./studioSettings";

export function AppearanceSection() {
  const gt = useGT();
  const studio = useStudioSettings();
  const [editing, setEditing] = useState(studio.themeMode === "custom");
  const [draft, setDraft] = useState(studio.themeColors);
  const labels: Record<ThemeColorKey, string> = {
    canvas: gt`Discussion background`,
    sidebar: gt`Sidebars background`,
    card: gt`Cards, panels and message field`,
    accent: gt`Accent color`,
    border: gt`Borders and dividers`,
    text: gt`Main text`,
    textMuted: gt`Secondary text`,
    bubble: gt`Your messages`,
  };
  return (
    <div data-feature="appearance-settings" className="flex flex-col gap-3">
      <Group title={gt`Studio theme`}>
        <Hint>{gt`Applies to the Amethyst Dusk theme, the Studio's own.`}</Hint>
        <div className="flex gap-2">
          <Button
            type="button"
            size="sm"
            variant={editing ? "outline" : "secondary"}
            aria-pressed={!editing}
            onClick={() => {
              setEditing(false);
              setDraft(DEFAULT_THEME_COLORS);
              writeStudioSettings({ themeMode: "default" });
            }}
          >
            {gt`Default`}
          </Button>
          <Button
            type="button"
            size="sm"
            variant={editing ? "secondary" : "outline"}
            aria-pressed={editing}
            onClick={() => {
              setEditing(true);
              setDraft(studio.themeColors);
            }}
          >
            {gt`Custom`}
          </Button>
        </div>
      </Group>
      {editing ? (
        <Group title={gt`Colors`}>
          {THEME_COLOR_KEYS.map((key) => (
            <label key={key} className="flex items-center justify-between gap-3">
              <span className="min-w-0">{labels[key]}</span>
              <span className="flex shrink-0 items-center gap-2">
                <code className="text-muted-foreground text-xs">{draft[key]}</code>
                <input
                  type="color"
                  className="h-7 w-10 cursor-pointer rounded border bg-transparent"
                  value={draft[key]}
                  onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
                />
              </span>
            </label>
          ))}
          {/* A preview of the colors being chosen, before they are applied. */}
          <div
            aria-hidden
            className="flex overflow-hidden rounded-lg border text-xs"
            style={{ borderColor: draft.border, color: draft.text, background: draft.canvas }}
          >
            <div className="w-20 p-2" style={{ background: draft.sidebar }}>
              <p style={{ color: draft.textMuted }}>{gt`Sidebar`}</p>
              <p className="mt-1 rounded px-1" style={{ background: draft.accent }}>
                {gt`Active`}
              </p>
            </div>
            <div className="flex flex-1 flex-col gap-2 p-2">
              <p className="self-end rounded-lg px-2 py-1" style={{ background: draft.bubble }}>
                {gt`Your message`}
              </p>
              <p>{gt`The answer of the agent.`}</p>
              <p
                className="rounded-lg border px-2 py-1"
                style={{
                  background: draft.card,
                  borderColor: draft.border,
                  color: draft.textMuted,
                }}
              >
                {gt`Message field`}
              </p>
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={() => {
              writeStudioSettings({ themeMode: "custom", themeColors: draft });
              toastManager.add({ type: "success", title: gt`Theme saved and applied` });
            }}
          >
            {gt`Save and apply`}
          </Button>
        </Group>
      ) : null}
    </div>
  );
}
