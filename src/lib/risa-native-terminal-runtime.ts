import {
  LinuxRuntimeError,
  runSandboxBash,
  type sandboxConfig,
} from "./risa-linux-sandbox";
import { parseNativeFrame, type NativeInput } from "./risa-native-terminal";

type Config = NonNullable<ReturnType<typeof sandboxConfig>>;
const tmux = "tmux -L risa-terminal";
const send = tmux + " send-keys -t risa:0.0";
const capture = [
  tmux +
    " display-message -p -t risa:0.0 'RISA_SCREEN #{pane_width} #{pane_height} #{cursor_x} #{cursor_y} #{cursor_flag} #{mouse_sgr_flag}'",
  tmux + " capture-pane -p -e -N -t risa:0.0",
].join(" && ");

function mouseBytes(x: number, y: number): string {
  const sequence = "\x1b[<0;" + x + ";" + y + "M\x1b[<0;" + x + ";" + y + "m";
  return Array.from(sequence, (value) =>
    value.charCodeAt(0).toString(16).padStart(2, "0"),
  ).join(" ");
}

export function nativeArguments(input: NativeInput): string[] {
  switch (input.kind) {
    case "refresh":
      return [capture];
    case "key":
      return [send + ' "$1" && sleep 0.1 && ' + capture, "risa-key", input.value];
    case "text":
      return [send + ' -l -- "$1" && sleep 0.1 && ' + capture, "risa-text", input.value];
    case "mouse":
      return [
        'if [ "$(' +
          tmux +
          " display-message -p -t risa:0.0 '#{mouse_sgr_flag}')\" = 1 ]; then " +
          send +
          " -H " +
          mouseBytes(input.x, input.y) +
          "; fi; sleep 0.1; " +
          capture,
      ];
  }
}

export async function nativeScreen(config: Config, id: string, input: NativeInput) {
  const result = await runSandboxBash(config, id, nativeArguments(input));
  if (result.exitCode !== 0) {
    throw new LinuxRuntimeError(
      "Native screen unavailable. Refresh or restart the session.",
    );
  }
  return parseNativeFrame(result.output);
}
