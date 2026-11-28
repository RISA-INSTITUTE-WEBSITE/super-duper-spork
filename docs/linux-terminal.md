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
