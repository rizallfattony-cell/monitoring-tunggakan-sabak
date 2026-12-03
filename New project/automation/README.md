# Agent WhatsApp Laporan MONALISA

Agent ini berjalan hanya di PC operasional. Ia mengambil Saldo Saat Ini dari EIS, menerapkannya sebagai Saldo Akhir MONALISA, memvalidasi laporan, lalu membuka grup WhatsApp yang dikonfigurasi untuk menyiapkan atau mengirim pesan.

## Pengaman

- User ID dan password EIS disimpan lokal sebagai `eis-credential.xml` dengan enkripsi Windows DPAPI. File hanya dapat dibuka oleh akun Windows dan laptop yang membuatnya, serta tidak masuk Git.
- Sesi MONALISA, EIS, dan WhatsApp tersimpan di profil Chrome lokal `.profile`.
- `config.json`, profil, log, dan ledger kirim tidak masuk Git.
- Laporan ditolak jika Saldo Awal, target, atau saldo saat ini belum valid.
- Impor EIS harus berasal dari hari yang sama.
- Satu laporan hanya bisa dikirim sekali per tanggal, kecuali operator menjalankan `node agent.cjs --send --force` setelah pemeriksaan manual.

## Persiapan PC tujuan

1. Pasang Node.js LTS dan Google Chrome.
2. Buka PowerShell di folder `automation`.
3. Jalankan `Set-ExecutionPolicy -Scope Process Bypass` bila skrip lokal diblokir.
4. Jalankan `./setup-agent.ps1`.
5. Masukkan nama grup uji persis seperti yang tampil di WhatsApp.
6. Masukkan User ID dan password EIS saat diminta. Password tidak tampil ketika diketik.
7. Login ke MONALISA dan WhatsApp Web di jendela Chrome khusus yang dibuka agent. EIS akan login otomatis saat pengujian.

## Tahapan aktivasi

1. Jalankan `npm.cmd run eis-test` untuk memastikan EIS dapat dibaca dan Saldo Akhir MONALISA terisi otomatis tanpa membuka WhatsApp.
2. Jalankan `./run-dry-test.ps1`. Agent mengambil ulang EIS dan hanya mengisi kolom chat, tidak menekan Kirim.
3. Periksa grup dan isi pesan.
4. Jalankan `./run-send.ps1` untuk satu kali pengiriman nyata.
5. Setelah pengiriman nyata berhasil, ubah `sendMode` di `config.json` dari `dry-run` menjadi `send`.
6. Jalankan `./install-schedule.ps1` untuk mengaktifkan jadwal harian pukul 16.15 WIB.

PC harus menyala, tidak sleep, terhubung internet, dan pengguna Windows masih login saat jadwal berjalan.

