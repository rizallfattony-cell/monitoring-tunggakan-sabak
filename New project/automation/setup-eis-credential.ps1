$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$CredentialPath = Join-Path $Root "eis-credential.xml"

$UserId = Read-Host "User ID EIS"
if ([string]::IsNullOrWhiteSpace($UserId)) { throw "User ID EIS tidak boleh kosong." }
$Password = Read-Host "Password EIS (tidak akan terlihat saat diketik)" -AsSecureString
$Credential = New-Object System.Management.Automation.PSCredential($UserId.Trim(), $Password)
$Credential | Export-Clixml -LiteralPath $CredentialPath

Write-Host "Kredensial EIS disimpan terenkripsi untuk akun Windows '$env:USERNAME'." -ForegroundColor Green
Write-Host "File ini tidak dapat dibuka oleh akun Windows atau laptop lain." -ForegroundColor DarkGray
