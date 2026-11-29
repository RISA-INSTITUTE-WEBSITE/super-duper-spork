import { afterEach, describe, expect, it, vi } from "vitest";

import {
  diagnosticArguments,
  isPowerShellSource,
} from "@/lib/risa-powershell-diagnostics";
import { highlightPowerShell } from "@/lib/risa-powershell-highlight";
import { completionArguments, validCompletion } from "@/lib/risa-powershell-completion";
import { applyCompletion } from "@/lib/risa-powershell-completion-types";
import {
  gitBackupArguments,
  gitRestoreArguments,
  validGitBundle,
} from "@/lib/risa-powershell-git";
import { testRunArguments } from "@/lib/risa-powershell-test-run";
import { projectRunArguments } from "@/lib/risa-powershell-project-run";
import {
  parseProject,
  saveProjectScript,
  validProjectRun,
} from "@/lib/risa-powershell-project";
import {
  atOutputEnd,
  nextPollDelay,
  searchOutput,
  sessionTime,
} from "@/lib/risa-terminal-display";
import { terminalShortcut } from "@/lib/risa-terminal-shortcuts";

import { isShellInput, shellArguments, shellStartup } from "@/lib/risa-linux-interactive";
import {
  executeLinux,
  linuxRuntimeSource,
  sandboxConfig,
  stopLinux,
  signLinuxSession,
  verifyLinuxSession,
  verifyLinuxSessionDetails,
} from "@/lib/risa-linux-sandbox";

describe("Linux sandbox session capabilities", () => {
  const secret = "a-test-secret-that-is-long-enough";

  it("binds a session to the verified user and server secret", () => {
    const token = signLinuxSession(
      { id: "sbx_example", user: "admin-one", expires: Date.now() + 60_000 },
      secret,
    );
    expect(verifyLinuxSession(token, "admin-one", secret)).toBe("sbx_example");
    expect(verifyLinuxSession(token, "admin-two", secret)).toBeNull();
    expect(verifyLinuxSession(token, "admin-one", "other-secret")).toBeNull();
    expect(verifyLinuxSession(token + "x", "admin-one", secret)).toBeNull();
  });

  it("rejects expired, malformed and path-like identifiers", () => {
    const expired = signLinuxSession(
      { id: "sbx_example", user: "admin", expires: Date.now() -...[truncated]