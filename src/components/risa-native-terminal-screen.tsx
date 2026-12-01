"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from "react";

import {
  nativeKey,
  renderStyle,
  styledLines,
  type NativeFrame,
  type NativeInput,
} from "@/lib/risa-native-terminal";

type Props = {
  enabled: boolean;
  busy: boolean;
  request: (
    input: NativeInput,
  ) => Promise<{ frame?: NativeFrame; error?: string; ended?: boolean }>;
  onEnded: (message: string, ended: boolean) => void;
};

function browserShortcut(event: KeyboardEvent<HTMLDivElement>) {
  const key = event.key.toLowerCase();
  const modifier = event.ctrlKey || event.metaKey;
  return (
    event.nativeEvent.isComposing ||
    (modifier && key === "v") ||
    (modifier && key === "c" && !!window.getSelection()?.toString())
  );
}

function mouseInput(
  event: MouseEvent<HTMLDivElement>,
  frame: NativeFrame | null,
): NativeInput | null {
  if (!frame?.mouse || window.getSelection()?.toString()) {
    return null;
  }
  const rect = event.currentTarget.getBoundingClientRect();
  const x = Math.floor((event.clientX - rect.left) / (rect.width / frame.columns)) + 1;
  const y = Math.floor((event.clientY - rect.top) / 20) + 1;
  return x >= 1 && x <= frame.columns && y >= 1 && y <= frame.rows
    ? { kind: "mouse", x, y }
    : null;
}

function NativeRows({ frame }: { frame: NativeFrame | null }) {
  if (!frame) {
    return null;
  }
  return (
    <>
      {styledLines(frame.lines).map((row, i) => (
        <div key={i} className="h-5 whitespace-pre">
          {row.map((run, j) => (
            <span key={j} style={renderStyle(run.style)}>
              {run.text}
            </span>
          ))}
        </div>
      ))}
      {frame.cursor && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute h-5 border border-cyan-300 bg-cyan-400/20"
          style={{ left: frame.x + "ch", top: frame.y * 20, width: "1ch" }}
        />
      )}
    </>
  );
}

export function NativeTerminalScreen({ enabled, busy, request, onEnded }: Props) {
  const [frame, setFrame] = useState<NativeFrame | null>(null);
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState(false);
  const queue = useRef<NativeInput[]>([]);
  const mounted = useRef(true);
  const inFlight = useRef(false);

  const refresh = useCallback(
    async (input: NativeInput) => {
      try {
        const result = await request(input);
        if (!mounted.current) {
          return;
        }
        if (result.frame) {
          setFrame(result.frame);
          setNotice("");
        } else {
          setNotice(result.error ?? "Native screen unavailable.");
          if (result.ended) {
            onEnded(result.error ?? "Session ended.", true);
          }
        }
      } catch {
        if (mounted.current) {
          setNotice("Native screen connection failed.");
        }
      }
    },
    [request, onEnded],
  );

  const drain = useCallback(async () => {
    if (inFlight.current || !queue.current.length || busy) {
      return;
    }
    inFlight.current = true;
    setPending(true);
    try {
      while (queue.current.length && mounted.current) {
        await refresh(queue.current.shift()!);
      }
    } finally {
      inFlight.current = false;
      if (mounted.current) {
        setPending(false);
      }
    }
  }, [busy, refresh]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      queue.current = [];
    };
  }, []);

  useEffect(() => {
    const tick = () => {
      if (queue.current.length) {
        void drain();
        return;
      }
      if (!enabled || busy || inFlight.current || document.hidden) {
        return;
      }
      inFlight.current = true;
      void refresh({ kind: "refresh" }).finally(() => {
        inFlight.current = false;
        void drain();
      });
    };
    const initial = window.setTimeout(tick, 0);
    const timer = window.setInterval(tick, 900);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(timer);
    };
  }, [enabled, busy, refresh, drain]);

  function submit(input: NativeInput) {
    if (busy || queue.current.length >= 32) {
      setNotice("Terminal busy. Retry your input.");
      return;
    }
    const last = queue.current.at(-1);
    if (
      last?.kind === "text" &&
      input.kind === "text" &&
      last.value.length + input.value.length <= 4000
    ) {
      last.value += input.value;
    } else {
      queue.current.push(input);
    }
    void drain();
  }

  function handleKey(event: KeyboardEvent<HTMLDivElement>) {
    if (browserShortcut(event)) {
      return;
    }
    const input = nativeKey(event);
    if (input) {
      event.preventDefault();
      submit(input);
    }
  }

  function handleClick(event: MouseEvent<HTMLDivElement>) {
    const input = mouseInput(event, frame);
    if (input) {
      submit(input);
    }
  }

  return (
    <div className="mx-4 mb-3 rounded border border-slate-700">
      <div className="flex items-center justify-between gap-2 p-2 text-xs text-slate-400">
        <span>
          {frame ? frame.columns + " × " + frame.rows : "Loading native screen"} ·{" "}
          {pending ? "Sending input" : "Focus screen to type"}
        </span>
        <button
          type="button"
          onClick={() => submit({ kind: "refresh" })}
          className="rounded border border-slate-600 px-2 py-1"
        >
          Refresh screen
        </button>
      </div>
      <div className="max-h-[70vh] overflow-auto bg-slate-950 p-2">
        <div
          role="textbox"
          aria-label="Native terminal input"
          aria-multiline="true"
          tabIndex={0}
          onKeyDown={handleKey}
          onPaste={(event) => {
            event.preventDefault();
            const value = event.clipboardData.getData("text").slice(0, 4000);
            if (value) {
              submit({ kind: "text", value });
            }
          }}
          onClick={handleClick}
          className="relative min-w-0 font-mono text-sm leading-5 text-slate-200 outline-none focus:ring-1 focus:ring-cyan-500"
          style={{ width: (frame?.columns ?? 80) + "ch" }}
        >
          <NativeRows frame={frame} />
        </div>
      </div>
      {notice && (
        <p role="status" className="p-2 text-xs text-amber-300">
          {notice}
        </p>
      )}
      <p className="p-2 text-xs text-slate-400">
        Native colours and cursor; SGR mouse clicks when requested by the application. Use
        the command box for mobile input.
      </p>
    </div>
  );
}
