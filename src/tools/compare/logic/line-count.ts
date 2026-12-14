export function lineLabel(count: number): string {
  return `${count} ${count === 1 ? "line" : "lines"}`;
}

export function lineCount(text: string): number {
  return text === "" ? 0 : text.split(/\r\n|\n|\r/).length;
}
