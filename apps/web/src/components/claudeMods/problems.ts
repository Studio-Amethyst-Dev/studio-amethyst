import { useGT } from "gt-react";

import type { ModProblem } from "./mods";

export function useProblemText() {
  const gt = useGT();
  return (problem: ModProblem) =>
    ({
      invalid: gt`This is not a valid mod. Names of commands and skills use a–z, 0–9 and hyphens.`,
      tooLarge: gt`This mod is too large (300 KB at most).`,
      remoteStyle: gt`Its styles load something from elsewhere, which is not allowed.`,
      reserved: gt`It takes over a command of the app. Give that command another name.`,
    })[problem];
}
