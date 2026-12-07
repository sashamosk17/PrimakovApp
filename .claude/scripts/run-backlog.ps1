# Autonomous backlog run: each task is a separate Claude Code process with a clean context.
# Usage (from project root):  powershell -ExecutionPolicy Bypass -File .claude/scripts/run-backlog.ps1 -Max 5
param([int]$Max = 5, [string]$Model = "sonnet")
$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

New-Item -ItemType Directory -Force .claude/logs | Out-Null
$log = ".claude/logs/backlog-$(Get-Date -Format yyyyMMdd-HHmm).log"
$prompt = "Follow the instructions in .claude/commands/next.md"

for ($i = 1; $i -le $Max; $i++) {
  $dirty = git status --porcelain --untracked-files=no
  if ($dirty) {
    Write-Host "Uncommitted changes in tracked files - stopping. Check 'git status'." -ForegroundColor Yellow
    break
  }
  Write-Host "=== Task $i of $Max ===" -ForegroundColor Cyan
  $out = claude -p $prompt --model $Model --permission-mode acceptEdits --max-turns 80 2>&1 | Out-String
  Write-Host $out
  Add-Content -Path $log -Value $out -Encoding UTF8
  if ($out -match "BACKLOG_DONE") { Write-Host "Backlog is empty." -ForegroundColor Green; break }
  if ($out -match "TASK_BLOCKED") { Write-Host "Task blocked - see [!] in docs/backlog.md" -ForegroundColor Yellow; break }
  if ($out -notmatch "TASK_DONE") { Write-Host "Run ended without TASK_DONE - stopping. See $log" -ForegroundColor Red; break }
}
Write-Host "Finished. Commits: git log --oneline -$Max   Log: $log"
