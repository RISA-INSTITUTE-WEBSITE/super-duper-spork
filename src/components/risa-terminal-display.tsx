"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { atOutputEnd, searchOutput, sessionTime } from "@/lib/risa-terminal-display";

export function TerminalCountdown({
  expires,
  active,
}: {
  expires: number;
  active: boolean;
}) {
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!active) {
      return;
    }
    const tick = () => setNow(Date.now());
    const initial = window.setTimeout(tick, 0);
    const timer = window.setInterval(tick, 1000);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(timer);
    };
  }, [active, expires]);
  if (!active) {
    return null;
  }
  return (
    <span
      aria-label="Session time remaining"
      className="font-mono tabular-nums text-amber-300"
    >
      {now ? sessionTime(expires, now) : "5:00"} remaining
    </span>
  );
}

export function TerminalDisplay({ transcript }: { transcript: string }) {
  const output = useRef<HTMLPreElement>(null);
  const follow = useRef(true);
  const [following, setFollowing] = useState(true);
  const [font, setFont] = useState(14);
  const [wrap, setWrap] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState("");
  const pieces = useMemo(() => searchOutput(transcript, query), [transcript, query]);

  useEffect(() => {
    if (output.current && follow.current) {
      output.current.scrollTop = output.current.scrollHeight;
    }
  }, [transcript, expanded, wrap, font]);

  function jumpToEnd() {
    follow.current = true;
    setFollowing(true);
    if (output.current) {
      output.current.scrollTop = output.current.scrollHeight;
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(transcript);
      setNotice("Output copied.");
    } catch {
      setNotice("Clipboard unavailable. Select the text or download output.");
    }
  }

  function download() {
    const url = URL.createObjectURL(
      new Blob([transcript], { type: "text/plain;charset=utf-8" }),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "risa-terminal-output.txt";
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 px-4 py-2 text-xs [&_button]:rounded [&_button]:border [&_button]:border-slate-600 [&_button]:px-2 [&_button]:py-1 [&_button:disabled]:opacity-50">
        <button
          type="button"
          aria-pressed={expanded}
          onClick={() => setExpanded((old) => !old)}
        >
          {expanded ? "Reduce terminal" : "Expand terminal"}
        </button>
        <button type="button" aria-pressed={wrap} onClick={() => setWrap((old) => !old)}>
          Wrap lines
        </button>
        <label className="flex items-center gap-1">
          Font
          <select
            aria-label="Terminal font size"
            value={font}
            onChange={(event) => setFont(Number(event.target.value))}
            className="rounded bg-slate-900 p-1"
          >
            {[12, 14, 16, 18, 20].map((size) => (
              <option key={size} value={size}>
                {size}px
              </option>
            ))}
          </select>
        </label>
        <button type="button" disabled={!transcript} onClick={() => void copy()}>
          Copy output
        </button>
        <button type="button" disabled={!transcript} onClick={download}>
          Download output
        </button>
        <button type="button" disabled={following} onClick={jumpToEnd}>
          Jump to latest
        </button>
        <input
          aria-label="Find in terminal output"
          value={query}
          maxLength={100}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Find in output"
          className="min-w-0 rounded border border-slate-700 bg-slate-900 px-2 py-1"
        />
        {query && <span>{pieces.filter((piece) => piece.match).length} matches</span>}
        {notice && <span role="status">{notice}</span>}
      </div>
      <pre
        ref={output}
        aria-label="Terminal output"
        tabIndex={0}
        onScroll={(event) => {
          const nearEnd = atOutputEnd(event.currentTarget);
          follow.current = nearEnd;
          setFollowing(nearEnd);
        }}
        style={{ fontSize: font }}
        className={
          (expanded ? "h-[70vh]" : "h-96") +
          " overflow-auto p-4 font-mono leading-relaxed text-green-200 " +
          (wrap ? "whitespace-pre-wrap break-words" : "whitespace-pre")
        }
      >
        {transcript &&
          pieces.map((piece, index) =>
            piece.match ? (
              <mark key={index} className="bg-amber-300 text-slate-950">
                {piece.text}
              </mark>
            ) : (
              <span key={index}>{piece.text}</span>
            ),
          )}
      </pre>
    </div>
  );
}
