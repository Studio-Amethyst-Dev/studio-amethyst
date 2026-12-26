/** Saves a text as a file on this computer. */
export function downloadText(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

export const textFileName = (title: string) =>
  `${title.replace(/[<>:"/\\|?*\u0000-\u001f]+/g, "_").slice(0, 80) || "t3"}.txt`;

export const fileNameOf = (path: string) => path.split(/[\\/]/).pop() ?? path;

export const isAbsolutePath = (path: string) => /^([a-z]:[\\/]|\\\\|\/)/i.test(path);

/** DD/MM/YYYY HH:MM in local time, or "" for a document added before dates were kept. */
export function addedStamp(iso: string | undefined): string {
  const date = new Date(iso ?? "");
  if (Number.isNaN(date.getTime())) return "";
  const two = (value: number) => String(value).padStart(2, "0");
  return `${two(date.getDate())}/${two(date.getMonth() + 1)}/${date.getFullYear()} ${two(date.getHours())}:${two(date.getMinutes())}`;
}
