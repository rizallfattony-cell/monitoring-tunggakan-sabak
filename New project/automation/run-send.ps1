$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
Push-Location $Root
try {
  & npm.cmd run send
  if ($LASTEXITCODE -ne 0) { throw "Pengiriman agent gagal (exit code $LASTEXITCODE)." }
} finally {
  Pop-Location
}

