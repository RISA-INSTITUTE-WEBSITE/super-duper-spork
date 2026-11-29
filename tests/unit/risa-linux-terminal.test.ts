import { Children, isValidElement, useState, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { backupPowerShellGit } from "../../src/app/workspace/linux-actions";
import { LinuxTerminal } from "../../src/components/risa-linux-terminal";
import { PowerShellIde } from "../../src/components/risa-powershell-ide";

vi.mock("../../src/app/workspace/linux-actions", () => ({
  backupPowerShellGit: vi.fn(),
}));
vi.mock("../../src/components/risa-powershell-ide", () => ({
  PowerShellIde: () => null,
}));
vi.mock("../../src/components/risa-powershell-guide", () => ({
  PowerShellGuide: () => null,
}));
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  useState: vi.fn(),
  useRef: (initial: unknown) => ({ current: initial }),
  useEffect: vi.fn(),
  useCallback: (callback: unknown) => callback,
}));

function findGitHandler(node: ReactNode): ((restore: boolean) => void) | undefined {
  for (const child of Children.toArray(node)) {
    if (
      !isValidElement<{ children?: ReactNode; onGit?: (restore: boolean) => void }>(child)
    ) {
      continue;
    }
    if (child.type === PowerShellIde) {
      return child.props.onGit;
    }
    const handler = findGitHandler(child.props.children);
    if (handler) {
      return handler;
    }
  }
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("PowerShell Git backup feedback", () => {
  it.each([
    [{ saved: true }, "Committed Git history backed up."],
    [{ error: "Git cloud backup failed." }, "Git cloud backup failed."],
    [{ error: "Session expired.", sessionEnded: true }, "Session expired."],
    [{ error: "Start a PowerShell session first." }, "Start a PowerShell session first."],
  ] as const)("handles the backup response %j", async (result, notice) => {
    const setState = vi.fn();
    // Exercise the IDE callback with an active session, without starting a live sandbox.
    vi.mocked(useState)
      .mockImplementation((initial?: unknown): [unknown, typeof setState] => [
        initial,
        setState,
      ])
      .mockReturnValueOnce(["powershell", setState])
      .mockReturnValueOnce(["active-session", setState]);
    vi.mocked(backupPowerShellGit).mockResolvedValue(result);

    const onGit = findGitHandler(LinuxTerminal({ active: true }));
    expect(onGit).toBeTypeOf("function");
    onGit!(false);

    await vi.waitFor(() => expect(setState).toHaveBeenCalledWith(notice));
    expect(backupPowerShellGit).toHaveBeenCalledWith("active-session");
    expect(setState).not.toHaveBeenCalledWith("Project operation failed.");
  });
});
