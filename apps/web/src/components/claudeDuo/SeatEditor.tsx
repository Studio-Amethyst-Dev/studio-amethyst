import { useAtomValue } from "@effect/atom-react";
import { useGT } from "gt-react";
import { PlusIcon, XIcon } from "lucide-react";

import { deriveProviderInstanceEntries } from "../../providerInstances";
import { primaryServerProvidersAtom } from "../../state/server";
import { AccountModelPicker } from "../claudeStartup/AccountModelPicker";
import { Button } from "../ui/button";
import { MAX_SEATS, MIN_SEATS, newSeat, useDuoStore } from "./store";

/** The connector, account and model of every side of the Duo. */
export function SeatEditor() {
  const gt = useGT();
  const entries = deriveProviderInstanceEntries(useAtomValue(primaryServerProvidersAtom));
  const [duo, setDuo] = useDuoStore();
  return (
    <div className="flex flex-col gap-2 text-xs">
      {duo.seats.map((seat, index) => (
        <fieldset key={seat.id} className="flex flex-col gap-1 rounded-md border p-2">
          <legend className="px-1 font-medium">{gt`AI ${{ number: index + 1 }}`}</legend>
          <AccountModelPicker
            entries={entries}
            value={seat}
            onChange={(value) =>
              setDuo((current) => ({
                ...current,
                seats: current.seats.map((other) =>
                  other.id === seat.id ? { id: seat.id, ...value } : other,
                ),
              }))
            }
          />
          {duo.seats.length > MIN_SEATS ? (
            <Button
              type="button"
              size="xs"
              variant="ghost"
              className="self-end"
              onClick={() =>
                setDuo((current) => ({
                  ...current,
                  seats: current.seats.filter((other) => other.id !== seat.id),
                }))
              }
            >
              <XIcon />
              {gt`Remove this AI`}
            </Button>
          ) : null}
        </fieldset>
      ))}
      {duo.seats.length < MAX_SEATS ? (
        <Button
          type="button"
          size="xs"
          variant="outline"
          className="self-start"
          onClick={() =>
            setDuo((current) => ({ ...current, seats: [...current.seats, newSeat()] }))
          }
        >
          <PlusIcon />
          {gt`Add an AI`}
        </Button>
      ) : null}
    </div>
  );
}
