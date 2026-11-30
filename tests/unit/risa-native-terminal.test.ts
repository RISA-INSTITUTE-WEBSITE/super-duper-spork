import { describe, expect, it } from "vitest";
import {
  ansiColor,
  nativeKey,
  parseNativeFrame,
  renderStyle,
  styledLines,
  validNativeInput,
} from "@/lib/risa-native-terminal";
import { nativeArguments } from "@/lib/risa-native-terminal-runtime";

describe("native terminal screen", () => {
  it("parses native screen metadata and preserves row positions", () => {
    const frame = parseNativeFrame("RISA_SCREEN 80 24 3 2 1 1\nfirst\nsecond\n");
    expect(frame).toMatchObject({
      columns: 80,
      rows: 24,
      x: 3,
      y: 2,
      cursor: true,
      mouse: true,
    });
    expect(frame.lines).toHaveLength(24);
    expect(frame.lines[1]).toBe("second");
    expect(() => parseNativeFrame("RISA_SCREEN 1000 24 0 0 1 0")).toThrow();
  });
  it("renders colours without interpreting HTML", () => {
    const rows = styledLines([
      "\x1b[31mRED\x1b[39m \x1b[38;2;12;34;56mRGB\x1b[0m",
      "<script>",
    ]);
    expect(rows[0][0].style.color).toBe(ansiColor(1));
    expect(rows[0][2].style.color).toBe("rgb(12,34,56)");
    expect(rows[1][0].text).toBe("<script>");
    expect(renderStyle({ reverse: true }).backgroundColor).toBe("#d1d5db");
    expect(ansiColor(196)).toBe("rgb(255,0,0)");
  });
  it("keeps literal input separate from shell and bounds mouse coordinates", () => {
    expect(validNativeInput({ kind: "mouse", x: 2, y: 3 })).toBe(true);
    expect(validNativeInput({ kind: "mouse", x: 200, y: 3 })).toBe(false);
    expect(validNativeInput({ kind: "key", value: "; bad" })).toBe(false);
    expect(nativeArguments({ kind: "text", value: "echo $HOME" })[2]).toBe("echo $HOME");
    expect(nativeArguments({ kind: "mouse", x: 2, y: 3 })[0]).toContain(
      "1b 5b 3c 30 3b 32 3b 33 4d",
    );
    expect(
      nativeKey({
        key: "ArrowUp",
        ctrlKey: false,
        altKey: false,
        metaKey: false,
        shiftKey: false,
      }),
    ).toEqual({ kind: "key", value: "Up" });
  });
});
