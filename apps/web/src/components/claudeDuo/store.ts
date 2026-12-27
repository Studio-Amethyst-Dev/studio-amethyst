import * as Schema from "effect/Schema";

import { useLocalStorage } from "../../hooks/useLocalStorage";
import { randomUUID } from "../../lib/utils";

const Seat = Schema.Struct({ id: Schema.String, instanceId: Schema.String, model: Schema.String });
export type DuoSeat = typeof Seat.Type;

const State = Schema.Struct({
  /** The discussions showing Duo, by thread key. */
  open: Schema.Record(Schema.String, Schema.Boolean),
  seats: Schema.Array(Seat),
  /** For each of them, the thread each seat answers in. */
  groups: Schema.Record(Schema.String, Schema.Record(Schema.String, Schema.String)),
});

export const newSeat = (): DuoSeat => ({ id: randomUUID(), instanceId: "", model: "" });
export const ACTIVE_RUN_STATUSES: ReadonlySet<string> = new Set([
  "queued",
  "preparing",
  "starting",
  "running",
  "waiting",
]);
export const MIN_SEATS = 2;
export const MAX_SEATS = 4;

const EMPTY: typeof State.Type = {
  open: {},
  seats: [
    { id: "first", instanceId: "", model: "" },
    { id: "second", instanceId: "", model: "" },
  ],
  groups: {},
};

export const useDuoStore = () => useLocalStorage("t3code:studio-duo:v1", EMPTY, State);
