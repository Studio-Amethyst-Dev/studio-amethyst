import type { ReactNode } from "react";

import { Input } from "../ui/input";
import { Switch } from "../ui/switch";

export function Group(props: { readonly title: string; readonly children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2 rounded-lg border bg-card p-3">
      <h3 className="font-medium text-primary">{props.title}</h3>
      {props.children}
    </section>
  );
}

export const Hint = ({ children }: { readonly children: ReactNode }) => (
  <p className="text-muted-foreground text-xs">{children}</p>
);

export function NumberField(props: {
  readonly label: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly step?: number;
  readonly onChange: (value: number) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-3">
      <span className="min-w-0">{props.label}</span>
      <Input
        // Remounts when the saved value changes, so the field never keeps a rejected entry.
        key={props.value}
        size="sm"
        type="number"
        className="w-28 shrink-0"
        min={props.min}
        max={props.max}
        step={props.step ?? 1}
        defaultValue={props.value}
        onBlur={(event) => {
          const value = event.target.valueAsNumber;
          if (Number.isFinite(value)) {
            props.onChange(Math.min(props.max, Math.max(props.min, value)));
          }
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
        }}
      />
    </label>
  );
}

export function SwitchField(props: {
  readonly label: string;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-3">
      <span className="min-w-0">{props.label}</span>
      <Switch checked={props.checked} aria-label={props.label} onCheckedChange={props.onChange} />
    </label>
  );
}

export function SliderField(props: {
  readonly label: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly shown: string;
  readonly onChange: (value: number) => void;
}) {
  return (
    <label className="flex items-center gap-3">
      <span className="w-40 shrink-0">{props.label}</span>
      <input
        type="range"
        className="min-w-0 flex-1 accent-primary"
        min={props.min}
        max={props.max}
        step={props.step}
        value={props.value}
        onChange={(event) => props.onChange(event.target.valueAsNumber)}
      />
      <span className="w-12 shrink-0 text-end tabular-nums">{props.shown}</span>
    </label>
  );
}

export function SelectField<T extends string>(props: {
  readonly label: string;
  readonly value: T;
  readonly options: ReadonlyArray<{ readonly value: T; readonly label: string }>;
  readonly onChange: (value: T) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-3">
      <span className="min-w-0">{props.label}</span>
      <select
        className="max-w-64 shrink-0 rounded-md border bg-popover px-2 py-1 text-foreground"
        value={props.value}
        onChange={(event) => props.onChange(event.target.value as T)}
      >
        {props.options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
