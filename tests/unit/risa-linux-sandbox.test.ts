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
      { id: "sbx_example", user: "admin", expires: Date.now() - 1 },
      secret,
    );
    const invalid = signLinuxSession(
      { id: "../other", user: "admin", expires: Date.now() + 60_000 },
      secret,
    );
    expect(verifyLinuxSession(expired, "admin", secret)).toBeNull();
    expect(verifyLinuxSession(invalid, "admin", secret)).toBeNull();
    expect(verifyLinuxSession("broken", "admin", secret)).toBeNull();
  });
});

describe("Linux runtime OIDC configuration", () => {
  const secret = "a-test-secret-that-is-long-enough";
  const claims = Buffer.from(
    JSON.stringify({ owner_id: "team_fixture", project_id: "prj_fixture" }),
  ).toString("base64url");
  const token = "fixture." + claims + ".signature";

  afterEach(() => vi.unstubAllEnvs());

  it("accepts the request token without a build-time environment token", () => {
    vi.stubEnv("VERCEL_OIDC_TOKEN", "");
    vi.stubEnv("RISA_LINUX_SESSION_SECRET", secret);
    expect(sandboxConfig(token)).toEqual({
      token,
      secret,
      team: "team_fixture",
      project: "prj_fixture",
    });
  });

  it("prefers a runtime token over the environment fallback", () => {
    vi.stubEnv("VERCEL_OIDC_TOKEN", "invalid");
    vi.stubEnv("RISA_LINUX_SESSION_SECRET", secret);
    expect(sandboxConfig(token)?.token).toBe(token);
  });

  it("uses the environment fallback for local development", () => {
    vi.stubEnv("VERCEL_OIDC_TOKEN", token);
    vi.stubEnv("RISA_LINUX_SESSION_SECRET", secret);
    expect(sandboxConfig()?.token).toBe(token);
  });

  it("rejects missing or malformed credentials", () => {
    vi.stubEnv("VERCEL_OIDC_TOKEN", "");
    vi.stubEnv("RISA_LINUX_SESSION_SECRET", secret);
    expect(sandboxConfig()).toBeNull();
    expect(sandboxConfig("invalid")).toBeNull();
    vi.stubEnv("RISA_LINUX_SESSION_SECRET", "");
    expect(sandboxConfig(token)).toBeNull();
  });
});

describe("Linux sandbox command execution", () => {
  const config = {
    token: "fixture",
    secret: "a-test-secret-that-is-long-enough",
    team: "team_fixture",
    project: "prj_fixture",
  };

  afterEach(() => vi.unstubAllGlobals());

  it("uses the provider's actual working directory instead of a fixed image path", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(
          [
            JSON.stringify({ command: { exitCode: null } }),
            JSON.stringify({ stream: "stdout", data: "/vercel\n" }),
            JSON.stringify({ command: { exitCode: 0 } }),
          ].join("\n"),
        ),
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(executeLinux(config, "sbx_fixture", "pwd")).resolves.toEqual({
      output: "/vercel\n",
      exitCode: 0,
    });
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body).not.toHaveProperty("cwd");
    expect(body.args[1]).not.toContain("/vercel/sandbox");
    expect(body.args[1]).toContain("OLDPWD");
    expect(body.args[1]).toContain("Previous directory unavailable");
    expect(body.args[3]).toBe("pwd");
  });

  it("keeps Linux stderr and nonzero exit codes rather than hiding them", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          new Response(
            [
              JSON.stringify({ stream: "stderr", data: "command not found\n" }),
              JSON.stringify({ command: { exitCode: 127 } }),
            ].join("\n"),
          ),
        ),
    );
    await expect(executeLinux(config, "sbx_fixture", "missing-command")).resolves.toEqual(
      {
        output: "command not found\n",
        exitCode: 127,
      },
    );
  });

  it("marks a missing or expired provider session as ended", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status: 410 })),
    );
    await expect(executeLinux(config, "sbx_fixture", "pwd")).rejects.toMatchObject({
      sessionEnded: true,
    });
  });

  it("reports a safe provider HTTP error without exposing response details", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status: 400 })),
    );
    await expect(executeLinux(config, "sbx_fixture", "pwd")).rejects.toThrow(
      "Sandbox request failed (HTTP 400).",
    );
  });
});

describe("interactive Linux input", () => {
  it("passes shell input literally instead of interpolating it into the runner", () => {
    const value = 'echo "$HOME"; printf hello';
    const input = { kind: "line", value } as const;
    expect(isShellInput(input)).toBe(true);
    const args = shellArguments(input);
    expect(args[0]).toContain(' -l -- "$1"');
    expect(args[0]).not.toContain(value);
    expect(args[2]).toBe(value);
  });

  it("accepts interactive keys and empty Enter while rejecting invalid inputs", () => {
    expect(isShellInput({ kind: "key", value: "C-c" })).toBe(true);
    expect(isShellInput({ kind: "line", value: "" })).toBe(true);
    expect(isShellInput({ kind: "key", value: "; bad" })).toBe(false);
    expect(isShellInput({ kind: "text", value: "a".repeat(4001) })).toBe(false);
    expect(isShellInput({ kind: "refresh", value: "bad" })).toBe(false);
  });
});

describe("Linux environment selection", () => {
  it("binds the runtime profile to the signed session", () => {
    const secret = "a-test-secret-that-is-long-enough";
    const data = {
      id: "sbx_test",
      user: "admin",
      expires: Date.now() + 60_000,
      profile: "arch",
    } as const;
    const token = signLinuxSession(data, secret);
    expect(verifyLinuxSessionDetails(token, "admin", secret)).toEqual(data);
    expect(verifyLinuxSessionDetails(token, "other", secret)).toBeNull();
  });
});

describe("PowerShell runtime", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("uses a verified snapshot rather than downloading software in a session", () => {
    const snapshotId = "snap_" + "A".repeat(28);
    vi.stubEnv("RISA_POWERSHELL_SNAPSHOT_ID", snapshotId);
    expect(linuxRuntimeSource("powershell")).toEqual({
      source: { type: "snapshot", snapshotId },
    });
    expect(linuxRuntimeSource("ubuntu")).toEqual({ image: "vercel/sandbox/universal" });
  });

  it("fails closed when a snapshot is not configured", () => {
    vi.stubEnv("RISA_POWERSHELL_SNAPSHOT_ID", "");
    expect(() => linuxRuntimeSource("powershell")).toThrow("snapshot is not configured");
  });

  it("starts the native PowerShell executable with telemetry disabled", () => {
    expect(shellStartup("powershell")).toContain("risa-powershell/pwsh");
    expect(shellStartup("powershell")).toContain("POWERSHELL_TELEMETRY_OPTOUT=1");
    expect(shellStartup("ubuntu")).toContain("bash --noprofile --norc -i");
  });
});

describe("PowerShell script editor and shortcuts", () => {
  it("sends multiline scripts as literal file contents", () => {
    const value = "$n = 3\n$n * $n";
    const input = { kind: "script", value } as const;
    expect(isShellInput(input)).toBe(true);
    const args = shellArguments(input);
    expect(args[0]).toContain('printf "%s" "$1"');
    expect(args[0]).toContain(' -l -- ". $file"');
    expect(args[0]).not.toContain(value);
    expect(args[2]).toBe(value);
    expect(isShellInput({ kind: "script", value: "a".repeat(16001) })).toBe(false);
  });

  it("completes a literal prefix using the shell's native Tab key", () => {
    const args = shellArguments({ kind: "complete", value: "Get-Chil" });
    expect(args[0]).toContain(" Tab");
    expect(args[2]).toBe("Get-Chil");
  });

  it("keeps browser text editing and exposes native shell keys", () => {
    const event = { ctrlKey: false, metaKey: false, altKey: false };
    expect(terminalShortcut({ ...event, key: "Tab" }, false)).toBe("Tab");
    expect(terminalShortcut({ ...event, key: "ArrowUp" }, true)).toBe("Up");
    expect(terminalShortcut({ ...event, key: "ArrowLeft" }, false)).toBeNull();
    expect(terminalShortcut({ ...event, ctrlKey: true, key: "c" }, true)).toBe("C-c");
    expect(terminalShortcut({ ...event, ctrlKey: true, key: "c" }, false)).toBeNull();
  });
});

describe("native PowerShell IDE", () => {
  it("parses literal source without executing it", () => {
    const source = "$x = 1\nWrite-Output $x";
    const args = diagnosticArguments(source);
    expect(args[0]).toContain("Parser]::ParseFile");
    expect(args[0]).not.toContain(source);
    expect(args[2]).toBe(source);
    expect(isPowerShellSource("a".repeat(16001))).toBe(false);
  });

  it("validates breakpoint lines and passes the script separately", () => {
    const input = { kind: "debug", value: "$x=1\n$x", line: 2 } as const;
    expect(isShellInput(input)).toBe(true);
    expect(isShellInput({ ...input, line: 3 })).toBe(false);
    expect(isShellInput({ ...input, line: 1.5 })).toBe(false);
    const args = shellArguments(input);
    expect(args[0]).toContain("Set-PSBreakpoint");
    expect(args[2]).toBe(input.value);
    expect(args[3]).toBe("2");
  });

  it("highlights common syntax while preserving the entire source", () => {
    const source = "# demo\nfunction Get-Square { $n = 2; Write-Output 'hi' }";
    const tokens = highlightPowerShell(source);
    expect(tokens.map((token) => token.text).join("")).toBe(source);
    expect(tokens.map((token) => token.kind)).toEqual(
      expect.arrayContaining([
        "comment",
        "keyword",
        "variable",
        "cmdlet",
        "number",
        "string",
      ]),
    );
  });
});

describe("PowerShell IntelliSense and local projects", () => {
  it("uses native completion with a separate cursor and source argument", () => {
    const source = "Get-ChildItem -Pa";
    const args = completionArguments(source, source.length);
    expect(args[0]).toContain("CommandCompletion]::CompleteInput");
    expect(args[0]).not.toContain(source);
    expect(args[2]).toBe(source);
    expect(validCompletion(source, source.length + 1)).toBe(false);
    expect(applyCompletion(source, { start: 14, length: 3, matches: [] }, "-Path")).toBe(
      "Get-ChildItem -Path",
    );
  });

  it("persists named scripts and replaces them case-insensitively", () => {
    const scripts = saveProjectScript([], { name: "lesson.ps1", source: "$x=1" });
    const updated = saveProjectScript(scripts, { name: "Lesson.ps1", source: "$x=2" });
    expect(parseProject(JSON.stringify(updated))).toEqual([
      { name: "Lesson.ps1", source: "$x=2" },
    ]);
    expect(() => saveProjectScript([], { name: "../bad.ps1", source: "" })).toThrow();
  });
});

describe("PowerShell multi-file project execution", () => {
  it("writes separate literal file arguments and validates the entry", () => {
    const files = [
      { name: "main.ps1", source: '. "$PSScriptRoot/helper.ps1"' },
      { name: "helper.ps1", source: "Write-Output 'RISA'" },
    ];
    expect(validProjectRun(files, "main.ps1")).toBe(true);
    expect(validProjectRun(files, "missing.ps1")).toBe(false);
    const args = projectRunArguments(files, "main.ps1", true);
    // Main's runner refactor must retain the active-project marker used by Git backup.
    expect(args[0]).toContain('printf "%s" "$dir" > /tmp/risa-active-project || exit 1');
    expect(args[0]).not.toContain(files[1].source);
    expect(args.slice(4)).toEqual([
      "main.ps1",
      files[0].source,
      "helper.ps1",
      files[1].source,
    ]);
    expect(
      validProjectRun([...files, { ...files[0], name: "MAIN.ps1" }], "main.ps1"),
    ).toBe(false);
  });
});

describe("persistent Git and test workflows", () => {
  it("validates bounded base64 bundles and keeps data separate from the shell", () => {
    expect(validGitBundle("YWJjZA==")).toBe(true);
    expect(validGitBundle("bad; command")).toBe(false);
    expect(validGitBundle("A".repeat(20004))).toBe(false);
    expect(gitBackupArguments()[0]).toContain("bundle create");
    expect(gitRestoreArguments("YWJjZA==")[2]).toBe("YWJjZA==");
  });

  it("runs saved test files as literal source in a separate PowerShell process", () => {
    const files = [{ name: "main.Tests.ps1", source: "throw 'failed'" }];
    const args = testRunArguments(files, files[0].name);
    expect(args[0]).toContain("exit 1");
    expect(args[0]).not.toContain(files[0].source);
    expect(args.slice(3)).toEqual([files[0].name, files[0].source]);
  });
});

describe("Runtime transport resilience", () => {
  const config = {
    token: "fixture",
    secret: "a-test-secret-that-is-long-enough",
    team: "team_fixture",
    project: "prj_fixture",
  };

  afterEach(() => vi.unstubAllGlobals());

  it("reports malformed JSON as a safe runtime error", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("not-json")));
    await expect(executeLinux(config, "sbx_fixture", "pwd")).rejects.toThrow(
      "Sandbox returned an invalid command response.",
    );
  });

  it("rejects redirects and normalizes network failures", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("private provider details"));
    vi.stubGlobal("fetch", fetchMock);
    await expect(executeLinux(config, "sbx_fixture", "pwd")).rejects.toThrow(
      "Sandbox connection interrupted.",
    );
    expect(fetchMock.mock.calls[0][1].redirect).toBe("error");
  });

  it("treats an expired sandbox shutdown as already stopped", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status: 410 })),
    );
    await expect(stopLinux(config, "sbx_fixture")).resolves.toBeUndefined();
  });

  it("cleans up temporary PowerShell test projects", () => {
    expect(
      testRunArguments([{ name: "main.Tests.ps1", source: "" }], "main.Tests.ps1")[0],
    ).toContain("trap 'rm -rf");
  });
});

describe("terminal display and native screen sizing", () => {
  it("accepts only fixed native window dimensions", () => {
    const input = { kind: "resize", value: "wide" } as const;
    expect(isShellInput(input)).toBe(true);
    expect(shellArguments(input)[0]).toContain("resize-window -t risa:0 -x 132 -y 40");
    expect(isShellInput({ kind: "resize", value: "80; echo unexpected" })).toBe(false);
  });

  it("preserves literal output and highlights exact searches", () => {
    const output = "a.b A.B axb";
    const pieces = searchOutput(output, "a.b");
    expect(pieces.map((piece) => piece.text).join("")).toBe(output);
    expect(pieces.filter((piece) => piece.match).map((piece) => piece.text)).toEqual([
      "a.b",
      "A.B",
    ]);
  });

  it("uses adaptive polling and never shows a negative countdown", () => {
    expect(nextPollDelay(true, false)).toBe(1200);
    expect(nextPollDelay(false, false)).toBe(4500);
    expect(nextPollDelay(false, true)).toBe(8000);
    expect(sessionTime(62000, 1000)).toBe("1:01");
    expect(sessionTime(1000, 62000)).toBe("0:00");
    expect(atOutputEnd({ scrollHeight: 300, scrollTop: 160, clientHeight: 140 })).toBe(
      true,
    );
    expect(atOutputEnd({ scrollHeight: 300, scrollTop: 0, clientHeight: 140 })).toBe(
      false,
    );
  });
});
