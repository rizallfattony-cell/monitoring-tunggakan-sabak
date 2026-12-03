$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$ConfigPath = Join-Path $Root "config.json"
$ExamplePath = Join-Path $Root "config.example.json"
$CredentialPath = Join-Path $Root "eis-credential.xml"
$CredentialSetup = Join-Path $Root "setup-eis-credential.ps1"

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  throw "Node.js belum terpasang. Pasang Node.js LTS terlebih dahulu."
}
if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
  throw "npm belum tersedia. Perbaiki instalasi Node.js terlebih dahulu."
}

Push-Location $Root
try {
  Write-Host "Memasang dependensi agent..." -ForegroundColor Cyan
  & npm.cmd install
  if ($LASTEXITCODE -ne 0) { throw "Pemasangan dependensi agent gagal (exit code $LASTEXITCODE)." }

  if (-not (Test-Path -LiteralPath $ConfigPath)) {
    $Config = Get-Content -Raw -LiteralPath $ExamplePath | ConvertFrom-Json
    $GroupName = Read-Host "Nama grup WhatsApp uji (harus sama persis)"
    if ([string]::IsNullOrWhiteSpace($GroupName)) { throw "Nama grup tidak boleh kosong." }
    $Config.whatsappGroupName = $GroupName.Trim()
    $Json = $Config | ConvertTo-Json -Depth 5
    $Utf8NoBom = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText($ConfigPath, $Json, $Utf8NoBom)
    Write-Host "Config lokal dibuat: $ConfigPath" -ForegroundColor Green
  } else {
    Write-Host "Config lokal sudah ada dan tidak ditimpa." -ForegroundColor Yellow
  }

  if (-not (Test-Path -LiteralPath $CredentialPath)) {
    & $CredentialSetup
    if ($LASTEXITCODE -ne 0) { throw "Setup kredensial EIS gagal (exit code $LASTEXITCODE)." }
  } else {
    Write-Host "Kredensial EIS terenkripsi sudah tersedia." -ForegroundColor Yellow
  }

  Write-Host "Membuka sesi Chrome khusus agent..." -ForegroundColor Cyan
  & npm.cmd run setup-session
  if ($LASTEXITCODE -ne 0) { throw "Setup sesi Chrome gagal (exit code $LASTEXITCODE)." }
  Write-Host "Setup selesai. Jalankan .\run-dry-test.ps1 untuk simulasi." -ForegroundColor Green
} finally {
  Pop-Location
}

