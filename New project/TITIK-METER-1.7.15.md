# Titik Meter SIMONTOK 1.7.15

## Perubahan

- Daftar WO hanya menampilkan nama pelanggan, alamat, KOLOK, No Urut, dan status pekerjaan.
- Urutan daftar mengikuti pola Daftung: KOLOK, lalu No Urut terkecil.
- GPS dan foto hanya tersedia setelah petugas membuka detail pelanggan.
- Tombol GPS menampilkan proses pencarian, akurasi terbaik, hasil berhasil, dan alasan kegagalan.
- Pencarian GPS menunggu pembacaan baru sampai 20 detik dan tetap mensyaratkan akurasi di bawah 10 meter.

## Verifikasi

```powershell
cd .\SIMONTOK-Android-Admin
.\gradlew.bat :app:assembleDebug :app:assembleDebugAndroidTest :app:testDebugUnitTest
```

## Publikasi

```powershell
.\tools\publish-release-1.7.15.ps1
```

Skrip publikasi mengaktifkan pembaruan wajib. Jalankan hanya setelah APK online sudah diverifikasi.
