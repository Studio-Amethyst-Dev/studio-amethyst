import * as Schema from "effect/Schema";
import { create } from "zustand";

import { useLocalStorage } from "../../hooks/useLocalStorage";
import { randomUUID } from "../../lib/utils";
import { type Cause, EMPTY_QUEUE, type ThreadQueue } from "./runner";

const CauseSchema = Schema.Struct({
  kind: Schema.Literals(["tool-loop", "text-loop", "stall", "crash"]),
  detail: Schema.String,
});

const Item = Schema.Struct({
  id: Schema.String,
  text: Schema.String,
  selection: Schema.optional(Schema.Struct({ instanceId: Schema.String, model: Schema.String })),
});

const Queue = Schema.Struct({
  items: Schema.Array(Item),
  history: Schema.optional(Schema.Array(Item)),
  paused: Schema.Boolean,
  attempts: Schema.Number,
  sent: Schema.optional(Schema.Struct({ messageId: Schema.String, at: Schema.Number })),
  interrupting: Schema.optional(Schema.Struct({ runId: Schema.String, cause: CauseSchema })),
  ackRunId: Schema.optional(Schema.String),
  batch: Schema.optional(Schema.Boolean),
  watched: Schema.optional(Schema.String),
  failures: Schema.Array(
    Schema.Struct({ cause: CauseSchema, prompt: Schema.String, at: Schema.String }),
  ),
});

const Store = Schema.Struct({
  /** By thread key. */
  queues: Schema.Record(Schema.String, Queue),
  watchdog: Schema.Struct({
    enabled: Schema.Boolean,
    /** Restart runs started by hand too; on unless switched off. */
    restartMine: Schema.optional(Schema.Boolean),
    stallSeconds: Schema.Number,
  }),
});

const EMPTY_STORE: typeof Store.Type = {
  queues: {},
  watchdog: { enabled: true, stallSeconds: 45 },
};

export function useAutoStore() {
  const [store, setStore] = useLocalStorage("t3code:auto-queue:v1", EMPTY_STORE, Store);
  return {
    store,
    queueFor: (threadKey: string): ThreadQueue => store.queues[threadKey] ?? EMPTY_QUEUE,
    update: (threadKey: string, change: (queue: ThreadQueue) => ThreadQueue) =>
      setStore((current) => ({
        ...current,
        queues: {
          ...current.queues,
          [threadKey]: change(current.queues[threadKey] ?? EMPTY_QUEUE),
        },
      })),
    setWatchdog: (patch: Partial<typeof Store.Type.watchdog>) =>
      setStore((current) => ({ ...current, watchdog: { ...current.watchdog, ...patch } })),
  };
}

export const addPrompt = (
  queue: ThreadQueue,
  afterIndex = queue.items.length - 1,
): ThreadQueue => ({
  ...queue,
  items: queue.items.toSpliced(afterIndex + 1, 0, { id: randomUUID(), text: "" }),
});

/** What is on screen but not worth persisting. */
export const useAutoView = create<{
  readonly openThread: string | null;
  /** A silence in a manual run, waiting for the user to decide. */
  readonly stalled: Readonly<Record<string, Cause>>;
  /** Accounts over the budget the user set, with when it resets. */
  readonly overBudget: Readonly<Record<string, number | null>>;
}>(() => ({ openThread: null, stalled: {}, overBudget: {} }));

export const toggleDrawer = (threadKey: string) =>
  useAutoView.setState(({ openThread }) => ({
    openThread: openThread === threadKey ? null : threadKey,
  }));
