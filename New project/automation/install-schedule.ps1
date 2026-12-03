$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$ConfigPath = Join-Path $Root "config.json"
$Runner = Join-Path $Root "run-send.ps1"

if (-not (Test-Path -LiteralPath $ConfigPath)) { throw "Jalankan setup-agent.ps1 terlebih dahulu." }
$Config = Get-Content -Raw -LiteralPath $ConfigPath | ConvertFrom-Json
if ($Config.sendMode -ne "send") {
  throw "Jadwal belum dipasang karena sendMode masih '$($Config.sendMode)'. Ubah ke 'send' setelah dry-run berhasil."
}

$TaskName = "MONALISA-Laporan-WA-1615"
$Action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$Runner`""
$Trigger = New-ScheduledTaskTrigger -Daily -At $Config.scheduleTime
$Settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -WakeToRun -ExecutionTimeLimit (New-TimeSpan -Minutes 10)
$Principal = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName $TaskName -Action $Action -Trigger $Trigger -Settings $Settings -Principal $Principal -Description "Kirim laporan harian MONALISA ke grup WhatsApp pada pukul $($Config.scheduleTime)." -Force | Out-Null
Write-Host "Jadwal '$TaskName' aktif setiap hari pukul $($Config.scheduleTime)." -ForegroundColor Green

