# Windows integration test with the installed VS Code extension and no CLI on PATH.
$originalPath = $env:Path
try {
  $env:Path = "$env:SystemRoot\System32;$env:SystemRoot"
  $output = & "$PSHOME\powershell.exe" -NoProfile -File "$PSScriptRoot\start-codex.ps1" --version
  if ($LASTEXITCODE -ne 0 -or "$output" -notmatch 'codex-cli \d') {
    throw 'Expected Codex version with no codex command on PATH'
  }
  Write-Output "PASS $output"
} finally {
  $env:Path = $originalPath
}
