# Demo Otomasi Sponsorship untuk Staf & Magang

Demo berjalan dalam **TEST_MODE = TRUE**: semua email masuk ke `TEST_EMAIL` dan semua link WA terbuka ke `TEST_WA`. Tidak ada sponsor yang dihubungi.

## Persiapan (sebelum hari demo, ±20 menit)

- [ ] Isi **Nama Lengkap** (dan Email bila ada) di sheet `Anggota`. Lalu ubah Config `PAKSA_BUAT_ULANG_DRAFT = TRUE` dan jalankan **WF1** agar draft memakai nama lengkap. Flag kembali FALSE sendiri.
- [ ] Jalankan **WF0 · Siapkan Label Gmail** sekali.
- [ ] Jalankan **WF8 · Sinkron Obsidian** sekali (run pertama menulis ±500 catatan, agak lama). Buka Obsidian → *Open folder as vault* → `Documents\Obsidian\HME`.
- [ ] **WF2** dan **WF4** jangan di-Publish dulu; saat demo keduanya dijalankan manual.
- [ ] Demo pada hari kerja pukul 09:00–15:00. Di luar jam itu, sementara ubah `JAM_KIRIM` menjadi `00:00-23:59`.
- [ ] Jangan menguji WF2 pada hari yang sama sebelum demo (kuota uji 3 email/hari).
- [ ] Buka di layar: Google Sheet, n8n (http://localhost:5678), Gmail akun `TEST_EMAIL`, WhatsApp Desktop/Web, Obsidian.
- [ ] Opsional: ganti sementara `TEST_WA` dengan nomor rekan agar pesan WA terlihat terkirim ke orang lain.

## Urutan demo (±30–40 menit)

| # | Jalankan | Tunjukkan ke anggota |
|---|---|---|
| 1 | — | Sheet: kolom otomasi di `Database`, sheet `Template`, `Config` (TEST_MODE, PAUSE). Sheet tetap sumber utama data. |
| 2 | **WF1 · Siapkan Draft** | Draft Pesan & Link WA satu baris. Kosongkan Draft Pesan satu baris → jalankan WF1 lagi → draft muncul kembali. Jadwal asli: tiap pagi 06:00. |
| 3 | **WF5 · Digest Pagi** | Gmail uji: digest 3 anggota pertama (anggota A, B, C) + ringkasan Kadiv. Aslinya tiap anggota menerima digestnya sendiri pukul 07:00. |
| 4 | — | Dari digest **anggota C**, klik **Buka WA** → WhatsApp terbuka dengan pesan terisi → kirim. Di sheet centang *Sudah dihubungi?* dan isi *Tgl Dihubungi*. Catat ID barisnya. |
| 5 | **WF2 · Kirim Email** (Execute) | Email `[TEST]` masuk atas nama PIC; baris antrean teratas menjadi *Terkirim* dengan Gmail Thread ID. |
| 6 | Balas email itu dari Gmail uji → **WF4** (Execute) | Notifikasi "Balasan sponsor" masuk; *Ada Balasan* tercentang. Staf membalas dari akun sponsorship. |
| 7 | Ubah *Tgl Dihubungi* baris langkah 4 menjadi seminggu lalu → **WF5** lagi | *Follow Up Berikutnya* merah; digest anggota C berisi "Follow up jatuh tempo". Jelaskan FU1/FU2 dan kolom Hasil. |
| 8 | **WF8 · Sinkron Obsidian** | Dashboard Sponsor, catatan perusahaan (riwayat langkah 4–6), `Sponsor.base`, catatan anggota. |
| 9 | **WF6 · Laporan Mingguan** | Laporan masuk ke email Kadiv. |
| 10 | — | Jadwal otomatis (06:00, 07:00, tiap 5 menit, 07:10/17:10, Senin 08:00), PAUSE sebagai tombol darurat, [PANDUAN_ANGGOTA.md](PANDUAN_ANGGOTA.md). |

**Opsional, pelacak klik WA (hanya dari PC ini):** isi `BASE_URL_PELACAK = http://localhost:5678` → jalankan WF1 lalu WF5 → klik link dari PC → baris tercentang sendiri. Kosongkan lagi setelah demo dan jalankan WF1.

Catatan ID baris yang dipakai saat demo:

| Langkah | ID | Perusahaan |
|---|---|---|
| 4 & 7 (centang manual) | | |
| 5 & 6 (email WF2) | | |

## Setelah demo (bersih-bersih)

- [ ] Jalankan **WF7 · Reset Data Uji**: mengembalikan baris yang kena email, balasan, atau klik uji.
- [ ] Baris yang dicentang manual (langkah 4 & 7): hapus centang *Sudah dihubungi?* dan kosongkan *Tgl Dihubungi* sendiri. WF7 sengaja tidak menyentuh centang manual agar kontak sungguhan dari anggota tidak terhapus.
- [ ] Kembalikan `JAM_KIRIM`, `TEST_WA`, dan `BASE_URL_PELACAK` bila diubah.
- [ ] Jalankan **WF1** agar status & link diperbarui.
- [ ] Publish **WF1, WF5, WF6, WF8**. WF2 & WF4 di-Publish saat siap uji M2 (masih TEST_MODE) atau go-live.
