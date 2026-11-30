"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

import { updateNativeScreen } from "@/app/workspace/native-terminal-actions";
import { nativeKey, renderStyle, styledLines, type NativeFrame, type NativeInput } from "@/lib/risa-native-terminal";

type Props = {
  session: string;
  enabled: boolean;
  busy: boolean;
  locked: RefObject<boolean>;
  polling: RefObject<Promise<void> | null>;
  onEnded: (message: string, ended: boolean) => void;
};

export function NativeTerminalScreen({ session, enabled, busy, locked, polling, onEnded }: Props) {
  const [frame, setFrame] = useState<NativeFrame | null>(null);
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState(false);
  const queue = useRef<NativeInput[]>([]);
  const mounted = useRef(true);
  const refresh = useCallback(async (input: NativeInput) => {
    try {
      const result = await updateNativeScreen(session, input);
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
  }, [session, onEnded]);

  const drain = useCallback(async () => {
    if (locked.current || polling.current || !queue.current.length) {
      return;
    }
    locked.current = true;
    setPending(true);
    try {
      while (queue.current.length && mounted.current) {
        await refresh(queue.current.shift()!);
      }
    } finally {
      locked.current = false;
      if (mounted.current) {
        setPending(false);
      }
    }
  }, [locked, polling, refresh]);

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
      if (!enabled || locked.current || polling.current || document.hidden) {
        return;
      }
      polling.current = refresh({ kind: "refresh" }).finally(() => {
        polling.current = null;
        void drain();
      });
    };
    const initial = window.setTimeout(tick, 0);
    const timer = window.setInterval(tick, 900);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(timer);
    };
  }, [enabled, locked, polling, refresh, drain]);

  function submit(input: NativeInput) {
    if (busy || queue.current.length >= 32) {
      setNotice("Terminal busy. Retry your input.");
      return;
    }
    const last = queue.current.at(-1);
    if (last?.kind === "text" && input.kind === "text" && last.value.length + input.value.length <= 4000) {
      last.value += input.value;
    } else {
      queue.current.push(input);
    }
    void drain();
  }

  return (
    <div className="mx-4 mb-3 rounded border border-slate-700">
      <div className="flex items-center justify-between gap-2 p-2 text-xs text-slate-400">
        <span>{frame ? frame.columns + " × " + frame.rows : "Loading native screen"} · {pending ? "Sending input" : "Focus screen to type"}</span>
        <button type="button" onClick={() => submit({ kind: "refresh" })} className="rounded border border-slate-600 px-2 py-1">Refresh screen</button>
      </div>
      <div className="max-h-[70vh] overflow-auto bg-slate-950 p-2">
        <div
          role="textbox"
          aria-label="Native terminal input"
          aria-multiline="true"
          tabIndex={0}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "v")) {
              return;
            }
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "c" && window.getSelection()?.toString()) {
              return;
            }
            const input = nativeKey(event);
            if (input) {
              event.preventDefault();
              submit(input);
            }
          }}
          onPaste={(event) => {
            event.preventDefault();
            const value = event.clipboardData.getData("text").slice(0, 4000);
            if (value) {
              submit({ kind: "text", value });
            }
          }}
          onClick={(event) => {
            if (!frame?.mouse || window.getSelection()?.toString()) {
              return;
            }
            const rect = event.currentTarget.getBoundingClientRect();
            const x = Math.floor((event.clientX - rect.left) / (rect.width / frame.columns)) + 1;
            const y = Math.floor((event.clientY - rect.top) / 20) + 1;
            if (x >= 1 && x <= frame.columns && y >= 1 && y <= frame.rows) {
              submit({ kind: "mouse", x, y });
            }
          }}
          className="relative min-w-0 font-mono text-sm leading-5 text-slate-200 outline-none focus:ring-1 focus:ring-cyan-500"
          style={{ width: (frame?.columns ?? 80) + "ch" }}
        >
          {frame && styledLines(frame.lines).map((row, i) => (
            <div key={i} className="h-5 whitespace-pre">
              {row.map((run, j) => <span key={j} style={renderStyle(run.style)}>{run.text}</span>)}
            </div>
          ))}
          {frame?.cursor && (
            <span aria-hidden="true" className="pointer-events-none absolute h-5 border border-cyan-300 bg-cyan-400/20" style={{ left: frame.x + "ch", top: frame.y * 20, width: "1ch" }} />
          )}
        </div>
      </div>
      {notice && <p role="status" className="p-2 text-xs text-amber-300">{notice}</p>}
      <p className="p-2 text-xs text-slate-400">Native colours and cursor; SGR mouse clicks when requested by the application. Use the command box for mobile input.</p>
    </div>
  );
}
