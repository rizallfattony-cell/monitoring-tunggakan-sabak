# Titik Meter SIMONTOK 1.7.14

Titik Meter merupakan modul internal SIMONTOK. Pengguna tetap login memakai akun
SIMONTOK. Data operasional memakai backend Titik Meter yang sudah ada pada project
Supabase `fhallhlorzhqejkycdnu`, sedangkan JPEG tetap tersimpan di Google Drive
pribadi yang sudah terhubung.

## Urutan Persiapan

1. Backend Titik Meter harus memiliki migrasi `202612080003_simontok_bridge.sql`.
2. Edge Function `operations` harus memiliki secret `SIMONTOK_URL` dan
   `SIMONTOK_ANON_KEY` serta tetap menyimpan secret Google Drive lama.
3. Login `tm_profiles.login` harus sama dengan username SIMONTOK petugas.
4. WO tetap dibuat melalui web Titik Meter yang sudah ada.
5. Pasang APK `1.7.14` tanpa menghapus versi sebelumnya.
6. Login SIMONTOK, buka kartu **Titik Meter**, lalu tekan ikon sinkronisasi.

## Alur Petugas

1. WO tampil pada kartu dan halaman Titik Meter sesuai hak akses akun.
2. Petugas mengambil **Foto meter**, **Foto bangunan**, dan GPS presisi.
3. Kedua foto disimpan permanen di perangkat walaupun internet tidak tersedia.
4. GPS harus asli dan memiliki akurasi di bawah 10 meter.
5. Tombol sinkronisasi mengunggah foto ke Google Drive lalu memuat WO terbaru.
6. Hasil yang sukses otomatis menyelesaikan WO dan tidak dikirim dua kali.

## Keamanan

- Folder Google Drive tetap privat dan memakai token terenkripsi di server.
- Token login SIMONTOK diverifikasi server sebelum dipetakan ke petugas Titik Meter.
- Petugas hanya menerima WO yang ditugaskan kepada login yang sama.
- Web Titik Meter lama tetap menjadi tempat admin membuat dan memantau WO.
- Foto offline tidak dihapus ketika sinkronisasi gagal.

## Publikasi

Setelah seluruh perubahan di-commit pada branch `main`, jalankan:

```powershell
.\tools\publish-release-1.7.14.ps1
```

Script menerapkan migrasi lebih dahulu, mengunggah APK melalui Git/Vercel,
memverifikasi file hasil deployment, lalu mengaktifkan update wajib.
