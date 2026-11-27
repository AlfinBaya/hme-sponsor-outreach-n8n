# Otomasi Reach Out Sponsor dengan n8n (HME ITB)

Paket workflow n8n untuk mengelola reach out sponsor dari satu Google Sheet:

- menyiapkan draft pesan WA/email per perusahaan dari template;
- mengirim email pertama otomatis dengan kuota pemanasan;
- digest tugas harian ke tiap anggota (link WA berisi pesan siap kirim, telepon, follow up jatuh tempo);
- memantau inbox (balasan, bounce, auto-reply) dan memberi notifikasi;
- laporan mingguan, dan sinkron opsional ke vault Obsidian.

WhatsApp tidak dikirim otomatis: anggota membuka link `wa.me` lalu menekan kirim sendiri. Follow up dan balasan tetap dikerjakan manusia.

Diuji di **n8n 2.46.7** (Docker) di Windows.

## Isi paket

| Folder/berkas | Isi |
|---|---|
| `workflows/*.json` | 11 workflow siap impor (ID spreadsheet masih placeholder, lihat langkah 3) |
| `workflows/src/*.js` | Kode node Code; `lib.js` adalah logika bersama |
| `scripts/build_workflows.py` | Merakit ulang `workflows/*.json` dengan ID spreadsheet Anda |
| `scripts/make_sheet_template.py`, `scripts/prepare_sheet.py` | Pembuat template sheet & migrasi dari Excel |
| `sheet/Template_Sheet_Sponsorship.xlsx` | Template Google Sheet kosong (struktur kolom, Template pesan, Config) |
| `credentials/kredensial_kosong.json` | 3 kredensial kosong agar node langsung tertaut (tanpa rahasia) |
| `docker-compose.yml`, `.env.example` | Menjalankan n8n |
| `docs/PANDUAN_ANGGOTA.md` | Panduan 1 halaman untuk anggota |

## Prasyarat

- Docker Desktop.
- Satu akun Google untuk sistem (mengirim email & memiliki/mengedit sheet).
- Project Google Cloud dengan **Google Sheets API**, **Gmail API**, **Google Drive API** aktif.

## Langkah pemasangan

1. **Ekstrak paket**, lalu buat `.env` dari contoh:
   ```bash
   copy .env.example .env
   ```
   Isi `HME_LINK_SECRET` dengan string acak panjang. `HME_SHEET_ID` diisi di langkah 2.

2. **Buat Google Sheet.** Unggah `sheet/Template_Sheet_Sponsorship.xlsx` ke Google Drive akun sistem → *Buka dengan Google Spreadsheet*. Ikuti sheet `Keterangan` di dalamnya: ubah kolom TRUE/FALSE menjadi checkbox, set zona waktu Jakarta, isi `Anggota` dan `Config` (wajib: `LINK_PROPOSAL`, `TEST_EMAIL`, `TEST_WA`, `EMAIL_KADIV`). Salin ID spreadsheet (bagian URL di antara `/d/` dan `/edit`) ke `HME_SHEET_ID` di `.env`.

3. **Rakit workflow dengan ID sheet Anda:**
   ```bash
   docker run --rm -v "${PWD}:/w" -w /w python:3.12-slim python -I scripts/build_workflows.py
   ```

4. **Jalankan n8n:**
   ```bash
   docker compose up -d
   ```
   Buka http://localhost:5678 dan buat akun owner. `docker-compose.yml` juga me-mount folder vault Obsidian `../Obsidian/HME` (ubah `OBSIDIAN_VAULT` di `.env`; buat foldernya beserta subfolder `Perusahaan`, `Anggota`, `Harian` bila memakai WF8).

5. **Impor kredensial kosong, lalu workflow** (urutan ini penting agar setiap node langsung tertaut ke kredensialnya):
   ```bash
   docker cp credentials/kredensial_kosong.json n8n:/tmp/kredensial.json
   ```
   ```bash
   docker exec n8n n8n import:credentials --input=/tmp/kredensial.json
   ```
   ```bash
   docker exec n8n n8n import:workflow --separate --input=/home/node/hme/workflows
   ```
   ```bash
   docker restart n8n
   ```
   Impor kredensial **cukup sekali**; mengimpornya lagi menghapus login Google yang sudah tersimpan.

6. **Isi kredensial di n8n** (Overview → Credentials):
   - Google Cloud → OAuth consent screen **In production** (bila *Testing*, token kedaluwarsa tiap 7 hari) → OAuth client tipe *Web application* dengan redirect URI `http://localhost:5678/rest/oauth2-credential/callback`.
   - **Google HME** dan **Gmail HME**: tempel Client ID/Secret → *Sign in with Google* dengan akun sistem → Save.
   - **OpenRouter HME**: hanya bila `AI_PERSONALISASI = TRUE` (isi `Bearer <api key>`).

## Uji coba (TEST_MODE = TRUE)

Selama `TEST_MODE = TRUE`, semua email masuk ke `TEST_EMAIL` dan semua link WA ke `TEST_WA`.

1. **WF9 · Tes Lingkungan** → hasil `status: OK`.
2. **WF1 · Siapkan Draft** → kolom ID, Kanal, Draft Pesan, Link WA terisi. Jalankan sekali lagi: log harus `draft dibuat 0`.
3. **WF0 · Siapkan Label Gmail** sekali.
4. **WF5 · Digest Pagi** → digest & ringkasan Kadiv masuk ke `TEST_EMAIL`; klik *Buka WA*.
5. **WF2 · Kirim Email** (hari kerja, dalam `JAM_KIRIM`) → email `[TEST]`; balas email itu lalu jalankan **WF4 · Pantau Inbox** → notifikasi balasan.
6. **WF6 · Laporan Mingguan**, **WF8 · Sinkron Obsidian** (opsional).
7. Sebelum go-live: **WF7 · Reset Data Uji**, lalu `TEST_MODE = FALSE`, jalankan WF1, dan Publish workflow terjadwal.

## Daftar workflow

| Workflow | Jadwal | Fungsi |
|---|---|---|
| WF0 · Siapkan Label Gmail | manual, sekali | Label `Sponsor/Tim 1–6`, `Sponsor/Belum Terpetakan` |
| WF1 · Siapkan Draft | 06:00 + manual | ID & kolom turunan, draft dari Template, Link WA |
| WF2 · Kirim Email Pertama | tiap 5 menit Sen–Jum | 1 email per run, kuota pemanasan, jeda acak |
| WF3 · Pelacak Klik WA | webhook `/webhook/wa` | Catat klik link WA (aktif bila `BASE_URL_PELACAK` diisi URL publik) |
| WF4 · Pantau Inbox | poll 5 menit | Balasan, bounce, auto-reply, belum terpetakan |
| WF5 · Digest Pagi | 07:00 Sen–Jum | Tugas per anggota + ringkasan Kadiv |
| WF6 · Laporan Mingguan | Senin 08:00 | Laporan ke `EMAIL_KADIV` |
| WF7 · Reset Data Uji | manual | Mengembalikan baris uji sebelum go-live |
| WF8 · Sinkron Obsidian | 07:10 & 17:10 | Catatan per perusahaan/anggota/hari ke vault |
| WF9 · Tes Lingkungan | manual | Cek secret, `$env`, zona waktu, akses vault |
| Error Handler | otomatis | Email ke Kadiv bila workflow lain error |

## Menyesuaikan untuk organisasi lain

- **Isi pesan**: edit sheet `Template` (placeholder `{{sapaan}}`, `{{perusahaan}}`, `{{nama_pengirim}}`, `{{link_proposal}}`, dll.).
- **Pengaturan**: semua di sheet `Config` (kuota, jam kirim, jumlah tugas per orang, kill switch `PAUSE`).
- **Alamat akun pengirim**: kode menyebut `akun-sistem@example.com` (untuk link thread Gmail & filter pesan sendiri) di `workflows/src/wf4_klasifikasi.js`, `wf5_susun_digest.js`, `wf8_obsidian.js`. Ganti, lalu rakit ulang (langkah 3) dan impor ulang.
- **Tim**: nama tim mengikuti pola `Tim 1 – ...` s.d. `Tim 6 – ...`; label Gmail dibuat oleh `workflows/src/wf0_label.js`.
- Setelah mengubah file di `workflows/src/`, selalu rakit ulang lalu impor ulang. Impor ulang menonaktifkan workflow yang diimpor; Publish lagi setelahnya.

## Keamanan

- Jangan membagikan `.env` (berisi `HME_LINK_SECRET`) atau data kontak sponsor.
- Sheet berisi nama & nomor pribadi kontak: batasi akses berbagi ke anggota divisi.
