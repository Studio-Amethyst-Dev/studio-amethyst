import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { LibrarySkill } from "@t3tools/contracts/skills";
import { useMessages } from "gt-react";

import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";

const NONE: ReadonlyArray<LibrarySkill> = [];

/** The environment's shared skills, or none when this connection may not manage providers. */
export function useSkillLibrary(environmentId: EnvironmentId | null) {
  const query = useEnvironmentQuery(
    environmentId === null ? null : serverEnvironment.skills({ environmentId, input: {} }),
    useMessages(),
  );
  return { skills: query.data?.skills ?? NONE, error: query.error, refresh: query.refresh };
}
