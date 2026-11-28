#!/usr/bin/env bash
# Run only inside a disposable universal Ubuntu preparation sandbox.
set -euo pipefail
version=7.6.10
digest=e261cabc91c78a9afe8d1e5f24731ab0d38204735ab2ec94b0af55102652e10d
archive=$(mktemp)
trap 'rm -f "$archive"' EXIT
curl -fLsS --max-time 65 "https://github.com/PowerShell/PowerShell/releases/download/v${version}/powershell-${version}-linux-x64.tar.gz" -o "$archive"
printf '%s  %s\n' "$digest" "$archive" | sha256sum -c -
mkdir -p "$HOME/.local/risa-powershell"
tar -xzf "$archive" -C "$HOME/.local/risa-powershell"
chmod +x "$HOME/.local/risa-powershell/pwsh"
sudo sed -i 's|http://archive.ubuntu.com|https://archive.ubuntu.com|g; s|http://security.ubuntu.com|https://security.ubuntu.com|g' /etc/apt/sources.list.d/ubuntu.sources
sudo apt-get -o Acquire::Retries=0 -o Acquire::https::Timeout=20 update -qq
sudo env DEBIAN_FRONTEND=noninteractive apt-get install -qq -y --no-install-recommends libicu78
sudo apt-get clean
sudo rm -rf /var/lib/apt/lists/*
POWERSHELL_TELEMETRY_OPTOUT=1 "$HOME/.local/risa-powershell/pwsh" -NoLogo -NoProfile -NonInteractive -Command '$PSVersionTable.PSVersion.ToString(); (Get-Command Get-ChildItem).Name'
