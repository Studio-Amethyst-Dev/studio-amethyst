/** The skill a tool call asked for, or null when the call is not a skill. */
export function skillOfCall(toolName: string | null, input: unknown): string | null {
  if (toolName?.toLowerCase() !== "skill") return null;
  const record = typeof input === "object" && input !== null ? input : {};
  const name = (record as { skill?: unknown }).skill ?? (record as { name?: unknown }).name;
  return typeof name === "string" && name.trim() !== "" ? name.trim().replace(/^\//, "") : null;
}

export const asText = (value: unknown) =>
  value === undefined || value === null
    ? ""
    : typeof value === "string"
      ? value
      : JSON.stringify(value, null, 2);
