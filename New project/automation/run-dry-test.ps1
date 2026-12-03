$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
Push-Location $Root
try {
  & npm.cmd run dry-run
  if ($LASTEXITCODE -ne 0) { throw "Simulasi agent gagal (exit code $LASTEXITCODE)." }
} finally {
  Pop-Location
}

