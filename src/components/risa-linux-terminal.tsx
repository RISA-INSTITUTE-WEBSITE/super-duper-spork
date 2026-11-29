"use client";

import { type KeyboardEvent, useCallback, useEffect, useRef, useState } from "react";

import {
  backupPowerShellGit,
  restorePowerShellGit,
  testPowerShellProject,
  endLinuxSession,
  executePowerShellProject,
  runLinuxCommand,
  startLinuxSession,
  suggestPowerShell,
  updateLinuxShell,
  validatePowerShellScript,
} from "@/app/workspace/linux-actions";
import { TerminalCountdown, TerminalDisplay } from "@/components/risa-terminal-display";
import { useTerminalPoll } from "@/components/use-risa-terminal-poll";
import { terminalSizes, type TerminalSize } from "@/lib/risa-terminal-display";
import { PowerShellIde } from "@/components/risa-powershell-ide";
import { PowerShellGuide } from "@/components/risa-powershell-guide";
import { linuxProfiles, type LinuxProfile } from "@/lib/risa-linux-profiles";
import type { ShellInput } from "@/lib/risa-linux-interactive";
import type { ProjectScript } from "@/lib/risa-powershell-project";
import { terminalShortcut } from "@/lib/risa-terminal-shortcuts";

const keyButtons = [
  ["Tab", "Tab"],
  ["Esc", "Escape"],
  ["↑", "Up"],
  ["↓", "Down"],
  ["←", "Left"],
  ["→", "Right"],
  ["Backspace", "BSpace"],
  ["Ctrl+C", "C-c"],
  ["Ctrl+D", "C-d"],
  ["Ctrl+X", "C-x"],
  ["Ctrl+O", "C-o"],
  ["Ctrl+Z", "C-z"],
  ["Page up", "PageUp"],
  ["Page down", "PageDown"],
];

type ShellResult = Awaited<ReturnType<typeof updateLinuxShell>>;

function terminalError(result: ShellResult): string {
  return "error" in result ? (result.error ?? "Terminal request failed.") : "";
}

function terminalControlState(busy: boolean, session: string, interactive: boolean) {
  const unavailable = busy || !session;
  return {
    unavailable,
    startDisabled: busy || !!session,
    interactiveDisabled: unavailable || !interactive,
  };
}

function powerShellState(profile: LinuxProfile, session: string, transcript: string) {
  return {
    ready: !!session && profile === "powershell",
    debugging: !!session && /\[DBG\]:[^\n]*>>\...[truncated]