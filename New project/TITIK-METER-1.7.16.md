# Titik Meter SIMONTOK 1.7.16

## Perubahan

- Foto kWh meter dihapus dari alur aplikasi.
- Penyelesaian WO cukup memakai GPS presisi dan satu foto rumah pelanggan.
- Sinkronisasi hanya mengunggah foto rumah ke Google Drive.
- Backend bridge menerima satu foto rumah tanpa mengubah alur web Titik Meter lama.

## Verifikasi

```powershell
cd .\SIMONTOK-Android-Admin
.\gradlew.bat :app:assembleDebug :app:assembleDebugAndroidTest :app:testDebugUnitTest
```

## Publikasi

```powershell
.\tools\publish-release-1.7.16.ps1
```
