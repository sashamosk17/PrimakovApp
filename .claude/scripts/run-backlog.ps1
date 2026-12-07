# Autonomous backlog run: each task is a separate Claude Code process with a clean context.
# Usage (from project root):
#   powershell -ExecutionPolicy Bypass -File .claude/scripts/run-backlog.ps1 -Max 5
#   -Model opus          use Opus instead of Sonnet
#   -Mode auto           let Claude Code auto-approve safe commands (if your plan has auto mode)
param([int]$Max = 5, [string]$Model = "sonnet", [string]$Mode = "acceptEdits")
$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

New-Item -ItemType Directory -Force .claude/logs | Out-Null
$log = ".claude/logs/backlog-$(Get-Date -Format yyyyMMdd-HHmm).log"

function Get-BlockedTask {
  $m = Select-String -Path docs/backlog.md -Encoding UTF8 -Pattern '^## (BE-[0-9A-Za-z]+) .*\[!\]' | Select-Object -First 1
  if ($m) { return $m.Matches[0].Groups[1].Value } else { return $null }
}

for ($i = 1; $i -le $Max; $i++) {
  $prompt = "Follow the instructions in .claude/commands/next.md"
  $dirty = git status --porcelain --untracked-files=no -- . ':!.github'
  if ($dirty) {
    $blocked = Get-BlockedTask
    if ($blocked) {
      Write-Host "Resuming blocked task $blocked from the current working tree." -ForegroundColor Yellow
      $prompt = "Follow the instructions in .claude/commands/next.md for task $blocked (status [!], resume it)"
    } else {
      Write-Host "Uncommitted changes in tracked files and no [!] task - stopping. Check 'git status'." -ForegroundColor Yellow
      break
    }
  }
  Write-Host "=== Task $i of $Max (started $(Get-Date -Format HH:mm)) ===" -ForegroundColor Cyan
  $out = claude -p $prompt --model $Model --permission-mode $Mode --max-turns 80 2>&1 | Out-String
  Write-Host $out
  Add-Content -Path $log -Value $out -Encoding UTF8
  if ($out -match "BACKLOG_DONE") { Write-Host "Backlog is empty." -ForegroundColor Green; break }
  if ($out -match "TASK_BLOCKED") { Write-Host "Task blocked - see [!] in docs/backlog.md" -ForegroundColor Yellow; break }
  if ($out -notmatch "TASK_DONE") { Write-Host "Run ended without TASK_DONE - stopping. See $log" -ForegroundColor Red; break }
}
Write-Host "Finished. Commits: git log --oneline -$Max   Log: $log"
