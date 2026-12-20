# Project config cannot disable skills on this CLI release.
$rules = Get-Content "$PSScriptRoot/ecc.txt" | ForEach-Object {
  if ($_ -notmatch '^[a-z0-9-]+$') { throw 'Invalid skill name' }
  "{name='$_',enabled=false}"
}
& codex -c "skills.config=[$($rules -join ',')]" @args
exit $LASTEXITCODE
