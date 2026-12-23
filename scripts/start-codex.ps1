$ErrorActionPreference = 'Stop'
$cli = Get-Command codex -CommandType Application,ExternalScript -ErrorAction SilentlyContinue |
  Select-Object -First 1 -ExpandProperty Source
if (-not $cli) {
  # Standalone PowerShell does not inherit the VS Code extension's PATH.
  $arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { 'aarch64' } else { 'x86_64' }
  $cli = Get-ChildItem -Path "$HOME/.vscode/extensions/openai.chatgpt-*/bin/windows-$arch/codex.exe" -File -ErrorAction SilentlyContinue |
    Sort-Object LastWriteTimeUtc -Descending |
    Select-Object -First 1 -ExpandProperty FullName
}
if (-not $cli) {
  throw 'Codex not found. Install the Codex CLI or the OpenAI Codex extension for VS Code.'
}

# Project config cannot disable skills on this CLI release.
$rules = Get-Content "$PSScriptRoot/ecc.txt" | ForEach-Object {
  if ($_ -notmatch '^[a-z0-9-]+$') { throw 'Invalid skill name' }
  "{name='$_',enabled=false}"
}
& $cli -c "skills.config=[$($rules -join ',')]" @args
exit $LASTEXITCODE
