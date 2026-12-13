# Titik Meter SIMONTOK 1.7.17

## Kirim hasil WO

1. Buka Titik Meter. Membuka daftar hanya memperbarui WO, tanpa mengirim draf.
2. Pilih satu WO, ambil GPS dengan akurasi di bawah 10 m dan satu foto rumah.
3. Tekan **Kirim**. Setelah unggahan foto dan penyimpanan hasil dikonfirmasi,
   aplikasi kembali ke daftar dan menampilkan nomor WO yang berhasil dikirim.
4. Jika belum terkirim, perbaiki kendalanya lalu buka WO yang sama dan tekan
   **Kirim ulang**. Ikon sinkronisasi di daftar tetap mengirim semua WO lengkap.

## Jika otorisasi Google gagal

Admin membuka [Titik Meter](https://titik-meter-sabak.vercel.app), memilih
**Drive > Hubungkan ulang**, lalu memberi izin dengan akun pemilik folder yang
sama. Setelah konfirmasi Google, muat ulang web dan coba kirim ulang dari HP.
Jangan hapus data aplikasi atau mencopot APK selama masih ada WO lokal.

## Verifikasi

Di folder `SIMONTOK-Android-Admin`:

```powershell
.\gradlew.bat :app:assembleDebug :app:testDebugUnitTest :app:assembleDebugAndroidTest
```

Tes emulator: `TitikMeterStoreTest` dan `TitikMeterSendTest` memakai data uji
lokal, tanpa mengirim hasil ke Google Drive atau backend produksi.

## Publikasi

Jalankan `.\tools\publish-release-1.7.17.ps1` dari folder proyek yang sudah
di-commit. Skrip memeriksa unduhan APK sebelum menetapkan 1.7.17 sebagai
versi minimum dan versi terbaru untuk Android. Pasang tanpa mencopot APK lama.
