export type NativeFrame = {
  columns: number;
  rows: number;
  x: number;
  y: number;
  cursor: boolean;
  mouse: boolean;
  lines: string[];
};

export function parseNativeFrame(value: string): NativeFrame {
  const [header, ...lines] = value.split("\n");
  const match = /^RISA_SCREEN (\d+) (\d+) (\d+) (\d+) ([01]) ([01])$/.exec(header);
  if (!match) {
    throw new Error("Invalid native screen response.");
  }
  const [columns, rows, x, y] = match.slice(1, 5).map(Number);
  if (columns < 1 || columns > 132 || rows < 1 || rows > 40) {
    throw new Error("Unsupported screen size.");
  }
  return {
    columns,
    rows,
    x,
    y,
    cursor: match[5] === "1",
    mouse: match[6] === "1",
    lines: Array.from({ length: rows }, (_, i) => lines[i] ?? ""),
  };
}

type Style = {
  color?: string;
  backgroundColor?: string;
  fontWeight?: "bold";
  fontStyle?: "italic";
  textDecoration?: "underline";
  reverse?: boolean;
};
export type StyledRun = { text: string; style: Style };

const palette = [
  "#1e1e1e",
  "#e06c75",
  "#98c379",
  "#e5c07b",
  "#61afef",
  "#c678dd",
  "#56b6c2",
  "#d7dae0",
  "#737373",
  "#ff7b86",
  "#b5e890",
  "#ffe08a",
  "#87c5ff",
  "#e4a7ff",
  "#8be5ee",
  "#ffffff",
];

export function ansiColor(n: number): string {
  if (n < 16) {
    return palette[n] ?? palette[7];
  }
  if (n >= 232) {
    const shade = 8 + (Math.min(n, 255) - 232) * 10;
    return "rgb(" + [shade, shade, shade].join(",") + ")";
  }
  const value = n - 16;
  const levels = [0, 95, 135, 175, 215, 255];
  return (
    "rgb(" +
    [
      levels[Math.floor(value / 36)],
      levels[Math.floor(value / 6) % 6],
      levels[value % 6],
    ].join(",") +
    ")"
  );
}

function extendedColor(codes: number[], i: number) {
  if (codes[i + 1] === 5 && Number.isInteger(codes[i + 2])) {
    return { color: ansiColor(Math.max(0, Math.min(255, codes[i + 2]))), skip: 2 };
  }
  const rgb = codes.slice(i + 2, i + 5);
  if (codes[i + 1] === 2 && rgb.length === 3 && rgb.every((n) => n >= 0 && n <= 255)) {
    return { color: "rgb(" + rgb.join(",") + ")", skip: 4 };
  }
  return null;
}

function paletteStyle(style: Style, code: number): Style {
  if (code >= 30 && code <= 37) {
    return { ...style, color: ansiColor(code - 30) };
  }
  if (code >= 40 && code <= 47) {
    return { ...style, backgroundColor: ansiColor(code - 40) };
  }
  if (code >= 90 && code <= 97) {
    return { ...style, color: ansiColor(code - 90 + 8) };
  }
  if (code >= 100 && code <= 107) {
    return { ...style, backgroundColor: ansiColor(code - 100 + 8) };
  }
  return style;
}

const attributes: Record<number, Style> = {
  1: { fontWeight: "bold" },
  3: { fontStyle: "italic" },
  4: { textDecoration: "underline" },
  7: { reverse: true },
  22: { fontWeight: undefined },
  23: { fontStyle: undefined },
  24: { textDecoration: undefined },
  27: { reverse: false },
  39: { color: undefined },
  49: { backgroundColor: undefined },
};

function sgr(style: Style, value: string): Style {
  const codes = value.split(";").map(Number);
  for (let i = 0; i < codes.length; i++) {
    const code = codes[i];
    if (code === 38 || code === 48) {
      const color = extendedColor(codes, i);
      if (color) {
        style = { ...style, [code === 38 ? "color" : "backgroundColor"]: color.color };
        i += color.skip;
      }
    } else {
      style = code === 0 ? {} : { ...paletteStyle(style, code), ...attributes[code] };
    }
  }
  return style;
}

export function renderStyle(style: Style): Omit<Style, "reverse"> {
  const { reverse, color, backgroundColor, ...rest } = style;
  return {
    ...rest,
    color: reverse ? (backgroundColor ?? "#111827") : color,
    backgroundColor: reverse ? (color ?? "#d1d5db") : backgroundColor,
  };
}

export function styledLines(lines: string[]): StyledRun[][] {
  let style: Style = {};
  return lines.map((line) => {
    const runs: StyledRun[] = [];
    const pattern = new RegExp("\\x1b\\[([0-9;]*)m", "g");
    let offset = 0;
    for (const match of line.matchAll(pattern)) {
      const start = match.index;
      if (start > offset) {
        runs.push({ text: line.slice(offset, start), style });
      }
      style = sgr(style, match[1]);
      offset = start + match[0].length;
    }
    if (offset < line.length) {
      runs.push({ text: line.slice(offset), style });
    }
    return runs;
  });
}

const keys = [
  "Enter",
  "Escape",
  "Tab",
  "BSpace",
  "Up",
  "Down",
  "Left",
  "Right",
  "Home",
  "End",
  "PageUp",
  "PageDown",
  "DC",
  "IC",
  "BTab",
  ...Array.from({ length: 12 }, (_, i) => "F" + (i + 1)),
  ...Array.from({ length: 26 }, (_, i) => "C-" + String.fromCharCode(97 + i)),
];

export type NativeInput =
  | { kind: "refresh" }
  | { kind: "key"; value: string }
  | { kind: "text"; value: string }
  | { kind: "mouse"; x: number; y: number };

function validMouse(v: { x: number; y: number }): boolean {
  return (
    Number.isInteger(v.x) &&
    Number.isInteger(v.y) &&
    v.x >= 1 &&
    v.x <= 132 &&
    v.y >= 1 &&
    v.y <= 40
  );
}

export function validNativeInput(input: unknown): input is NativeInput {
  if (!input || typeof input !== "object") {
    return false;
  }
  const v = input as NativeInput;
  switch (v.kind) {
    case "refresh":
      return true;
    case "key":
      return keys.includes(v.value);
    case "text":
      return (
        typeof v.value === "string" && v.value.length <= 4000 && !v.value.includes("\0")
      );
    case "mouse":
      return validMouse(v);
    default:
      return false;
  }
}

export function nativeKey(event: {
  key: string;
  ctrlKey: boolean;
  altKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
}): NativeInput | null {
  if (event.metaKey || event.altKey) {
    return null;
  }
  if (event.ctrlKey) {
    const value = "C-" + event.key.toLowerCase();
    return keys.includes(value) ? { kind: "key", value } : null;
  }
  const map: Record<string, string> = {
    ArrowUp: "Up",
    ArrowDown: "Down",
    ArrowLeft: "Left",
    ArrowRight: "Right",
    Backspace: "BSpace",
    Delete: "DC",
    Insert: "IC",
    Tab: event.shiftKey ? "BTab" : "Tab",
  };
  const value = map[event.key] ?? event.key;
  if (keys.includes(value)) {
    return { kind: "key", value };
  }
  return event.key.length === 1 ? { kind: "text", value: event.key } : null;
}
