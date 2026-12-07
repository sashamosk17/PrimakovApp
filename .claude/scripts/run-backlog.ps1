# Автономный прогон бэклога: каждая задача — отдельный запуск Claude Code с чистым контекстом.
# Запуск из корня проекта:  powershell -ExecutionPolicy Bypass -File .claude/scripts/run-backlog.ps1 -Max 5
param([int]$Max = 5, [string]$Model = "sonnet")
$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force .claude/logs | Out-Null
$log = ".claude/logs/backlog-$(Get-Date -Format yyyyMMdd-HHmm).log"

for ($i = 1; $i -le $Max; $i++) {
  if (git status --porcelain --untracked-files=no) {
    Write-Host "Есть незакоммиченные изменения в отслеживаемых файлах - останавливаюсь, проверьте git status." -ForegroundColor Yellow
    break
  }
  Write-Host "=== Задача $i из $Max ===" -ForegroundColor Cyan
  $out = claude -p "Выполни инструкции из .claude/commands/next.md" `
    --model $Model --permission-mode acceptEdits --max-turns 80 2>&1 | Out-String
  Write-Host $out
  Add-Content -Path $log -Value $out
  if ($out -match "BACKLOG_DONE") { Write-Host "Бэклог пуст." -ForegroundColor Green; break }
  if ($out -match "TASK_BLOCKED") { Write-Host "Задача заблокирована - см. [!] в docs/backlog.md" -ForegroundColor Yellow; break }
  if ($out -notmatch "TASK_DONE") { Write-Host "Запуск завершился без TASK_DONE - останавливаюсь, см. $log" -ForegroundColor Red; break }
}
Write-Host "Готово. Коммиты: git log --oneline -$Max ; лог: $log"
