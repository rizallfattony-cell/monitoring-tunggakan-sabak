$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
Push-Location $Root
try {
  & npm.cmd run eis-test
  if ($LASTEXITCODE -ne 0) { throw "Uji otomatisasi EIS gagal (exit code $LASTEXITCODE)." }
} finally {
  Pop-Location
}
