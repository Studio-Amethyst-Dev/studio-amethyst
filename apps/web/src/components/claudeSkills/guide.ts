import { create } from "zustand";

const COMMAND = /^\/my-skills(?:\s+(.*))?$/is;

/** The skill asked for by `/my-skills [name]`, "" for all of them, null for any other text. */
export function parseMySkillsCommand(text: string): string | null {
  const match = COMMAND.exec(text.trim());
  return match ? (match[1] ?? "").trim() : null;
}

/** An exact name wins; otherwise every name that contains the words typed. */
export function matchSkills<T extends { readonly name: string }>(
  skills: ReadonlyArray<T>,
  query: string,
): ReadonlyArray<T> {
  const wanted = query.replace(/^\//, "").toLowerCase();
  const exact = skills.filter((skill) => skill.name.toLowerCase() === wanted);
  return exact.length > 0
    ? exact
    : skills.filter((skill) => skill.name.toLowerCase().includes(wanted));
}

/** The answer shown at the end of each thread. It never leaves this window. */
export const useSkillGuide = create<{
  readonly queries: Readonly<Record<string, string>>;
  readonly show: (threadKey: string, query: string) => void;
  readonly close: (threadKey: string) => void;
}>((set) => ({
  queries: {},
  show: (threadKey, query) =>
    set((state) => ({ queries: { ...state.queries, [threadKey]: query } })),
  close: (threadKey) =>
    set((state) => {
      if (!(threadKey in state.queries)) return state;
      const { [threadKey]: _, ...queries } = state.queries;
      return { queries };
    }),
}));
