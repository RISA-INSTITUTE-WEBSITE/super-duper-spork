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
    const url ...[truncated]