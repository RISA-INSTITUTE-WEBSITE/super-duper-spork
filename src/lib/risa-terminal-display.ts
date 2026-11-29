export const terminalSizes = {
  compact: { columns: 80, rows: 24, label: "80 × 24" },
  standard: { columns: 100, rows: 30, label: "100 × 30" },
  wide: { columns: 132, rows: 40, label: "132 × 40" },
} as const;

export type TerminalSize = keyof typeof terminalSizes;

export function isTerminalSize(value: unknown): value is TerminalSize {
  return value === "compact" || value === "standard" || value === "wide";
}

export function sessionTime(expires: number, now: number): string {
  const seconds = Math.max(0, Math.ceil((expires - now) / 1000));
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}

export function nextPollDelay(changed: boolean, failed: boolean): number {
  if (failed) {
    return 8000;
  }
  return changed ? 1200 : 4500;
}

export function atOutputEnd(scroll: {
  scrollHeight: number;
  scrollTop: number;
  clientHeight: number;
}): boolean {
  return scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 32;
}

export function searchOutput(output: string, query: string): { text: string; match: boolean }[] {
  if (!query) {
    return [{ text: output, match: false }];
  }
  const result: { text: string; match: boolean }[] = [];
  const escaped = query.replace(/[.*+?^$(){}|[\]\\]/g, "\\  const haystack = output.toLowerCase();
  const needle = query.toLowerCase();
  let start = 0;
  let index = haystack.indexOf(needle);
  while (index >= 0 && result.length < 2000) {
    result.push({ text: output.slice(start, index), match: false });
    result.push({ text: output.slice(index, index + query.length), match: true });
    start = index + query.length;
    index = haystack.indexOf(needle, start);
  }");
  const pattern = new RegExp(escaped, "gi");
  let start = 0;
  for (const match of output.matchAll(pattern)) {
    if (result.length >= 2000) {
      break;
    }
    const index = match.index;
    result.push({ text: output.slice(start, index), match: false });
    result.push({ text: match[0], match: true });
    start = index + match[0].length;
  }
  result.push({ text: output.slice(start), match: false });
  return result;
}
