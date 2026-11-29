export type PowerShellToken = { text: string; kind: string; offset: number };

const pattern =
  /#[^\n]*|"(?:[^"\x60]|\x60[\s\S])*"|'(?:[^']|'')*'|\$\{[^}]*\}|\$[\w:]+|\b(?:function|param|if|else|elseif|foreach|for|while|switch|try|catch|finally|return|throw|class|break|continue|begin|process|end)\b|\b[A-Za-z]+-[A-Za-z][\w-]*\b|\b\d+(?:\.\d+)?\b/gi;

function tokenKind(value: string): string {
  if (value.startsWith("#")) {
    return "comment";
  }
  if (/^['"]/.test(value)) {
    return "string";
  }
  if (value.startsWith("$")) {
    return "variable";
  }
  if (/^\d/.test(value)) {
    return "number";
  }
  if (value.includes("-")) {
    return "cmdlet";
  }
  return "keyword";
}

export function highlightPowerShell(source: string): PowerShellToken[] {
  const result: PowerShellToken[] = [];
  let cursor = 0;
  for (const match of source.matchAll(pattern)) {
    const offset = match.index;
    if (offset > cursor) {
      result.push({ text: source.slice(cursor, offset), kind: "plain", offset: cursor });
    }
    result.push({ text: match[0], kind: tokenKind(match[0]), offset });
    cursor = offset + match[0].length;
  }
  if (cursor < source.length) {
    result.push({ text: source.slice(cursor), kind: "plain", offset: cursor });
  }
  return result;
}
