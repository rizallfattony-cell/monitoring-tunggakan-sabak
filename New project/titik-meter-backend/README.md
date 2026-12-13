# Backend Titik Meter untuk SIMONTOK

Folder ini menyimpan perubahan produksi yang menghubungkan login SIMONTOK ke
backend Titik Meter `fhallhlorzhqejkycdnu`.

- `supabase/migrations/202612080003_simontok_bridge.sql` menyediakan transaksi
  penyelesaian WO untuk pengguna yang sudah diverifikasi oleh Edge Function.
- `supabase/migrations/202612130001_house_photo_only.sql` mengubah bridge
  SIMONTOK agar hanya memerlukan satu foto rumah.
- `supabase/functions/operations/index.ts` memverifikasi token SIMONTOK,
  memetakan username ke `tm_profiles.login`, mengambil WO petugas, serta tetap
  mengunggah JPEG ke Google Drive lama.

Nilai rahasia tidak disimpan di repository. Function produksi memerlukan:

- `SIMONTOK_URL`
- `SIMONTOK_ANON_KEY`
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `DRIVE_ENCRYPTION_KEY`

Migrasi dan function bridge mulai diterapkan ke backend produksi pada 8 Desember
2026. Folder Google Drive dan token terenkripsi yang sudah ada tidak diganti.
