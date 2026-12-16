export function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

const two = (n: number) => String(n).padStart(2, "0");

export function outputName(template: string, sourceName: string, targetExt: string, now: Date): string {
  const ext = extensionOf(sourceName);
  const base = ext ? sourceName.slice(0, -(ext.length + 1)) : sourceName;
  const date = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
  const time = [now.getHours(), now.getMinutes(), now.getSeconds()].map(two).join("-");
  const values: Record<string, string> = {
    name: base,
    extension: ext,
    date,
    time,
    datetime: `${date}T${time}`,
    unix: String(Math.floor(now.getTime() / 1000)),
  };
  const stem = (template.trim() || "%name%")
    .replace(/%(name|extension|datetime|date|time|unix)%/g, (_, key: string) => values[key])
    .replace(/[/:\0]/g, "-");
  return `${stem}.${targetExt}`;
}

/** How APFS compares names: case and Unicode normalization do not make two files. */
const key = (name: string) => name.normalize("NFC").toLowerCase();

export function dedupe(name: string, taken: ReadonlySet<string>): string {
  const used = new Set([...taken].map(key));
  const ext = extensionOf(name);
  const stem = ext ? name.slice(0, -(ext.length + 1)) : name;
  const tail = ext ? name.slice(stem.length) : "";
  let candidate = name;
  for (let n = 1; used.has(key(candidate)); n++) candidate = `${stem} (${n})${tail}`;
  return candidate;
}

export function isSource(path: string, sources: readonly string[]): boolean {
  return sources.some((source) => key(source) === key(path));
}
