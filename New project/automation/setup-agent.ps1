$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$ConfigPath = Join-Path $Root "config.json"
$ExamplePath = Join-Path $Root "config.example.json"

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  throw "Node.js belum terpasang. Pasang Node.js LTS terlebih dahulu."
}
if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
  throw "npm belum tersedia. Perbaiki instalasi Node.js terlebih dahulu."
}

Push-Location $Root
try {
  Write-Host "Memasang dependensi agent..." -ForegroundColor Cyan
  npm install

  if (-not (Test-Path -LiteralPath $ConfigPath)) {
    $Config = Get-Content -Raw -LiteralPath $ExamplePath | ConvertFrom-Json
    $GroupName = Read-Host "Nama grup WhatsApp uji (harus sama persis)"
    if ([string]::IsNullOrWhiteSpace($GroupName)) { throw "Nama grup tidak boleh kosong." }
    $Config.whatsappGroupName = $GroupName.Trim()
    $Config | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $ConfigPath -Encoding UTF8
    Write-Host "Config lokal dibuat: $ConfigPath" -ForegroundColor Green
  } else {
    Write-Host "Config lokal sudah ada dan tidak ditimpa." -ForegroundColor Yellow
  }

  Write-Host "Membuka sesi Chrome khusus agent..." -ForegroundColor Cyan
  npm run setup-session
  Write-Host "Setup selesai. Jalankan .\run-dry-test.ps1 untuk simulasi." -ForegroundColor Green
} finally {
  Pop-Location
}

