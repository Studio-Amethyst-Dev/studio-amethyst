/** `text` cut into the parts that match one of the lower-case words and the parts between. */
export function highlightParts(text: string, words: ReadonlyArray<string>) {
  const lower = text.toLowerCase();
  const parts: Array<{ readonly at: number; readonly text: string; readonly hit: boolean }> = [];
  let at = 0;
  while (at < text.length) {
    let start = text.length;
    let length = 0;
    for (const word of words) {
      const found = lower.indexOf(word, at);
      if (found === -1 || found > start) continue;
      if (found < start || word.length > length) length = word.length;
      start = found;
    }
    if (start > at) parts.push({ at, text: text.slice(at, start), hit: false });
    if (length === 0) break;
    parts.push({ at: start, text: text.slice(start, start + length), hit: true });
    at = start + length;
  }
  return parts;
}

/** Starts the preview near the first match, so two lines still show it. */
export function promptExcerpt(text: string, words: ReadonlyArray<string>): string {
  const flat = text.replace(/\s+/g, " ").trim();
  const lower = flat.toLowerCase();
  const first = Math.min(...words.map((word) => lower.indexOf(word)).filter((at) => at >= 0));
  const from = Number.isFinite(first) && first > 60 ? first - 30 : 0;
  return `${from > 0 ? "…" : ""}${flat.slice(from, from + 200)}`;
}
