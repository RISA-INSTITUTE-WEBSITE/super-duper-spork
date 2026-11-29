"use client";

import { useEffect, useRef, type RefObject } from "react";

import { updateLinuxShell } from "@/app/workspace/linux-actions";
import { nextPollDelay } from "@/lib/risa-terminal-display";

type PollOptions = {
  enabled: boolean;
  session: string;
  locked: RefObject<boolean>;
  polling: RefObject<Promise<void> | null>;
  onOutput: (output: string) => void;
  onError: (message: string, ended: boolean) => void;
};

export function useTerminalPoll({
  enabled,
  session,
  locked,
  polling,
  onOutput,
  onError,
}: PollOptions) {
  const last = useRef("");
  useEffect(() => {
    if (!enabled || !session) {
      return;
    }
    let disposed = false;
    let timer: number;
    function schedule(delay: number) {
      if (!disposed) {
        timer = window.setTimeout(tick, delay);
      }
    }
    async function refresh() {
      try {
        const result = await updateLinuxShell(session, { kind: "refresh", value: "" });
        if (disposed) {
          return nextPollDelay(false, false);
        }
        if ("output" in result) {
          const changed = last.current !== result.output;
          last.current = result.output;
          onOutput(result.output);
          return nextPollDelay(changed, false);
        }
        onError(
          result.error ?? "Refresh failed.",
          "sessionEnded" in result && !!result.sessionEnded,
        );
      } catch {
        if (!disposed) {
          onError("Refresh failed. Use Refresh to retry.", false);
        }
      }
      return nextPollDelay(false, true);
    }
    function tick() {
      if (locked.current || polling.current || document.hidden) {
        schedule(1200);
        return;
      }
      polling.current = refresh()
        .then(schedule)
        .finally(() => {
          polling.current = null;
        });
    }
    schedule(1200);
    return () => {
      disposed = true;
      window.clearTimeout(timer);
    };
  }, [enabled, session, locked, polling, onOutput, onError])...[truncated]