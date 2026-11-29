export type Completion = { text: string; label: string; kind: string };
export type CompletionResult = { start: number; length: number; matches: Completion[] };

export function applyCompletion(
  source: string,
  result: CompletionResult,
  text: string,
): string {
  return (
    source.slice(0, result.start) + text + source.slice(result.start + result.length)
  );
}
