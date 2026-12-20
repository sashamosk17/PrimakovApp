param([ValidateSet('start','stop')][string]$Action='start')
$ErrorActionPreference='Stop'
Set-Location "$PSScriptRoot/.."
New-Item -ItemType Directory -Force .local-check | Out-Null
$keyFile='.local-check/demo.keys'
if (!(Test-Path $keyFile)) {
  1..2 | ForEach-Object { [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N') } |
    Set-Content $keyFile -Encoding ascii
}
$env:LOCAL_DB_KEY,$env:LOCAL_JWT_KEY=Get-Content $keyFile
function Invoke-DemoStep {
  param($Program)
  & $Program @args
  if ($LASTEXITCODE) {throw "$Program failed ($LASTEXITCODE)"}
}
if ($Action -eq 'stop') {
  Invoke-DemoStep docker compose -f scripts/demo.yml stop
  return
}
foreach ($dir in 'backend','admin-web') {
  if (!(Test-Path "$dir/node_modules")) { Invoke-DemoStep npm.cmd --prefix $dir ci }
  if ($dir -eq 'admin-web') { $env:VITE_API_URL='/api' }
  Invoke-DemoStep npm.cmd --prefix $dir run build
}
Invoke-DemoStep docker compose -f scripts/demo.yml up -d --wait
Invoke-DemoStep docker compose -f scripts/demo.yml exec -T api node dist/cli/seedDemo.js
Write-Output 'http://127.0.0.1:13000'
