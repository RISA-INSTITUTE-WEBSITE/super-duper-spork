# Interactive Linux terminal (administrator preview)

Open Administration Centre → Labs → Practical Workspace → Linux terminal.
Start a session. The terminal runs a real, persistent interactive Bash shell in
a disposable Vercel Linux microVM using tmux as a PTY backend.

Enter commands or responses using Run / Enter. Send text types without pressing
Enter (useful in editors). Use the key buttons for Escape, Ctrl+C, Ctrl+D,
arrows and other interactive controls. The plain-text screen refreshes while
the terminal is visible. Long-running commands do not block input.

## Deployment prerequisites

- Enable Vercel OIDC for the RISA project and configure the server-only
  RISA_LINUX_SESSION_SECRET in the target deployment environment.
- Confirm Sandbox availability and monitor usage.

Each session is administrator-authorized, one vCPU, five minutes, no external
network, no exposed ports, no application secrets and no persistent snapshots.
The browser never receives a Vercel credential. Ending the session discards
its files and processes. The VM also expires automatically.

## Verification

On a fresh session run these commands individually:

```bash
pwd
mkdir practice
cd practice
echo RISA > lesson.txt
cat lesson.txt
export RISA_TEST=42
echo "$RISA_TEST"
alias hello='echo Hello'
hello
read -r -p "Name: " name
echo "$name"
python3 -q
```

Respond to the read prompt before continuing. In Python, enter print(6*7),
then use Ctrl+D. Try vim or nano with Send text and the editor key buttons,
top with q, and a long-running command with Ctrl+C.

The current image is Ubuntu, not Fedora or CentOS. Installed Linux commands
run with their real behavior. DNF, YUM and systemctl are not present in the
tested image; PID 1 is sandbox-init, not systemd. External networking and
online package installation are intentionally unavailable. This screen is a
plain-text PTY snapshot, not a full ANSI terminal emulator: colours, mouse
events, some key combinations and screen fidelity are limited. No finite Linux
installation contains every possible command.

## Linux environments

Ubuntu interactive is the default profile. Arch Linux command mode uses the
verified Vercel managed Arch image. The image includes Bash and pacman but
not tmux, nano or vim. It runs one Bash command per request, with persistent
files and working directory, not persistent variables or interactive programs.
Try `pacman -Q bash`, `pacman -Qi bash` and `cat /etc/os-release`.
Both environments run sandbox-init as PID 1, so systemd services cannot be
practised as on a full Linux VM. Rocky Linux/Fedora and DNF are not yet
available. A separately provisioned full VM is required for systemd lessons.

## Microsoft PowerShell 7

Select Microsoft PowerShell 7 — interactive before starting a session.
This is the genuine Linux x64 PowerShell 7.6.10 runtime, not a Bash alias
or a command simulator. Use Get-ChildItem (with the hyphen), Get-Location,
Set-Location, Get-Content, New-Item, and object pipelines. Windows-specific
providers and cmdlets, such as the registry provider, are not available.

The server-only RISA_POWERSHELL_SNAPSHOT_ID references a prepared Ubuntu
sandbox snapshot containing Microsoft PowerShell and Ubuntu libicu78.
The release archive is verified against Microsoft's published SHA-256.
New sessions restore that snapshot with deny-all network policy, no ports,
one vCPU and five-minute expiry. They never download packages on demand.
The snapshot expires after the provider's retention period; rotate it
before expiry and redeploy. Review storage costs and patch updates regularly.

Rebuild using scripts/prepare-powershell-snapshot.sh inside a disposable
universal Ubuntu preparation sandbox with only GitHub release and Ubuntu
archive domains allowed. Snapshot the verified VM, configure the new ID
in Vercel and test restoration with network denied before deployment.

### PowerShell script editor and native completion

Open Script editor for multiline scripts (up to 16,000 characters). Run script
writes the literal source into a private temporary .ps1 file in the guest and
dot-sources it in the persistent PowerShell session. Run at a PowerShell prompt,
not while a foreground program is waiting for input. Functions and variables
remain available after execution. The temporary file disappears when the VM ends.

In the command box, Tab sends a typed prefix for native shell completion.
With an empty local box, arrows and Ctrl+C / Ctrl+D / Ctrl+L / Ctrl+R / Ctrl+Z
send terminal keys. Use the on-screen controls for other combinations.
The command guide inserts editable native examples. Get-Command -Syntax uses
installed command metadata; Get-Help may provide partial offline help only.

### PowerShell IDE

Script editor now offers a highlighted editor, local .ps1 import/export, native
parser diagnostics and a line breakpoint debugger. Check syntax uses the
actual System.Management.Automation.Language.Parser in a separate guest
process: it parses only and does not evaluate the script. Diagnostics show
up to 30 errors with line and column. Requires an active PowerShell session.

Choose a breakpoint line, then Debug script at the idle PowerShell prompt.
When the native [DBG] prompt appears, use step into/over/out, Continue,
Call stack or Stop debug. Inspect variables by entering expressions at the
terminal prompt. Breakpoints are bound to the unique temporary script file.
The IDE is not a full language server; highlighting is lexical and the
debugger uses the real console debugger rather than a graphical stack view.
Local script files are not saved to the website. Session files expire with
the sandbox. Network and administrator restrictions remain unchanged.

### IntelliSense and local project explorer

Ctrl+Space or IntelliSense invokes the native PowerShell CommandCompletion
API in a separate guest process. Select a result to replace its exact source
range. It uses installed command and parameter metadata, not the current
interactive shell's variables or custom functions. Completion can load module
metadata and runs only in the isolated VM. Auto-check syntax is opt-in and
debounced by 1.2 seconds while the editor is visible; it does not execute scripts.

Project explorer explicitly saves up to 30 named scripts in browser local
storage, not the cloud. It survives refresh and session expiry. Use Save .ps1
for backups. Do not store secrets on shared devices. Clearing browser storage
removes the project. No changes to the five-minute VM or network policy.

### Cloud backups and project execution

The private cloud project table is owner-scoped with administrator membership
and RLS. Cloud backup and restore are explicit replacement operations with
confirmation; no background synchronization or remote credentials in the VM.
A maximum of 30 named scripts can be saved. Select a saved entry script and
Run project to stage the files into a fresh guest directory and dot-source
the entry. Use $PSScriptRoot to locate siblings. Open project in terminal
stages without running. Execution is limited to 64,000 source characters
in aggregate; save editor changes before staging.

Module discovery and import examples use installed modules only. Git
init/status/diff/add/commit/log examples are available in the guide; use
Open project in terminal first, and operate in the same staged directory.
Git history is ephemeral in the sandbox, not stored with cloud backups.
No network or remote repository authentication is provided.

### Persistent Git, synchronization and tests

Back up Git stores a native Git bundle of all committed refs in the user's
private cloud row (15 KB binary maximum). Restore Git clones it into a fresh
guest project and removes the temporary origin. Uncommitted changes are not
included; restored files are in the terminal, not automatically in the editor.
Automatic sync is opt-in after matching local/cloud projects, and synchronizes
explicit saves/deletions with a conditional cloud revision. Conflicts stop
sync without discarding local changes. Manual backup/restore disables sync.

Run tests executes a selected saved .Tests.ps1 entry in a separate offline
PowerShell process and reports its exit status. A terminating error fails;
write assertions using throw. This is not Pester or automatic test discovery.
PowerShellGet and PSResourceGet are installed; the guide exposes discovery,
repository metadata, and local module commands. Online installation remains
blocked. No remote Git credential or network access is provided.

### Terminal display and native screen controls

Expand or reduce the output area, change font size, wrap lines, search the
visible transcript, copy it or download it as text. Scrolling away from the
bottom pauses scroll-following; Jump to latest resumes it. The session timer
shows remaining time without extending the existing five-minute VM lease.

Interactive Ubuntu and PowerShell support native tmux resize presets:
80x24, 100x30 and 132x40. Arch command mode has no native screen to resize.
Live output polling uses a faster interval when output changes, backs off
when idle or on errors, and pauses when the page is hidden or Live output
is switched off. Refresh remains available. The transport is still a
plain-text pane snapshot, not a streaming ANSI terminal emulator.
