# Setup Otomasi Sponsorship HME ITB

Panduan untuk Kadiv (admin n8n & sheet). Semua langkah di PC Windows yang menjalankan Docker Desktop.

## Status saat ini

| Bagian | Status |
|---|---|
| Google Sheet [Sponsorship HME ITB 2026](https://docs.google.com/spreadsheets/d/GANTI_DENGAN_ID_SPREADSHEET/edit) | Sudah dimigrasi: `Sheet1` → `Database` (rumus dashboard ikut), 15 kolom otomasi, sheet `Anggota`, `Template`, `Config`, `Log`, zona waktu Asia/Jakarta |
| n8n (Docker) | Berjalan di http://localhost:5678 dengan `.env` (secret link WA sudah dibuat acak) |
| Kredensial n8n | `Google HME`, `Gmail HME`, `OpenRouter HME` sudah dibuat **kosong**. Perlu diisi (langkah 2) |
| Workflow | 11 workflow sudah diimpor. WF3 sudah aktif; yang lain menunggu kredensial |
| Obsidian | Vault `Documents\Obsidian\HME` sudah dibuat dan di-mount ke n8n (lihat bagian Obsidian) |

Kolom ID, Nomor WA, Kanal, dst. di sheet masih kosong. WF1 mengisinya pada run pertama (langkah 4).

## 1. Akun owner n8n

Buka http://localhost:5678, buat akun owner (cukup sekali). Jika container mati: `docker compose up -d` dari folder proyek.

## 2. Google OAuth (sekali, ±15 menit)

Login ke Google dengan **akun-sistem@example.com**.

1. Buka https://console.cloud.google.com → buat project baru, mis. `n8n HME`.
2. **APIs & Services → Library**: aktifkan **Google Sheets API**, **Gmail API**, dan **Google Drive API**.
3. **Google Auth Platform / OAuth consent screen**:
   - User type **External**, nama aplikasi `n8n HME`, email dukungan = akun sponsorship.
   - Di **Audience**, klik **Publish app** sampai statusnya **In production**. Jika tetap *Testing*, token kedaluwarsa tiap 7 hari dan semua workflow berhenti.
4. **Clients / Credentials → Create OAuth client ID** → tipe **Web application** → Authorized redirect URI:
   `http://localhost:5678/rest/oauth2-credential/callback` → simpan Client ID & Client Secret.
5. Di n8n: **Overview → Credentials** → buka **Google HME** → tempel Client ID/Secret → **Sign in with Google** (pilih akun sponsorship; di layar "Google hasn't verified this app" pilih *Advanced → Go to n8n HME*) → Save.
6. Ulangi untuk **Gmail HME** (Client ID/Secret yang sama boleh).
7. **OpenRouter HME** hanya perlu diisi bila nanti `AI_PERSONALISASI = TRUE`: ganti `ISI_API_KEY_OPENROUTER` dengan API key OpenRouter (formatnya `Bearer sk-or-...`).

Pastikan spreadsheet bisa diedit oleh akun sponsorship (Share → Editor) bila pemiliknya akun lain.

## 3. Isi sheet

- **Config**: `TEST_EMAIL`, `TEST_WA` (nomor WA Anda), `LINK_PROPOSAL` (Drive, akses *siapa saja yang memiliki link – Viewer*), `EMAIL_KADIV`, `INSTAGRAM_HME`, `WEBSITE_HME`. Biarkan `TEST_MODE = TRUE`.
- **Anggota**: isi `Nama Lengkap` (dipakai di sapaan & tanda tangan) dan `Email` setiap anggota. `Nama` harus sama persis dengan dropdown PIC.
- Bagikan sheet ke anggota (Editor).

## 4. Uji per milestone (TEST_MODE = TRUE)

Menjalankan workflow manual: buka workflow → **Execute workflow**. Mengaktifkan jadwal: tombol **Publish** (n8n 2.x) di kanan atas.

**M0 – data**
1. Jalankan **HME WF9 · Tes Lingkungan** → hasil `status: OK`.
2. Jalankan **HME WF1 · Siapkan Draft** (run pertama ±1 menit, menulis ±1.200 baris).
3. Cek sheet: kolom ID (`HME-0001`…), Nomor WA, Kanal, Status Otomasi terisi; baris ber-PIC punya Draft Pesan; sheet `Log` berisi "Ringkasan". Jalankan WF1 sekali lagi: Log harus menyebut `draft dibuat 0` (idempoten).
4. Jalankan **HME WF0 · Siapkan Label Gmail** sekali.

**M1 – WA & digest**
1. Jalankan **HME WF5 · Digest Pagi** manual. `TEST_EMAIL` menerima maks 3 digest anggota + ringkasan Kadiv.
2. Klik **Buka WA** di digest → WhatsApp terbuka ke `TEST_WA` dengan pesan terisi.
3. Uji pelacak (opsional, dari PC ini): isi `BASE_URL_PELACAK = http://localhost:5678` → jalankan WF1 → jalankan WF5 → klik link dari PC → sheet baris tersebut tercentang **Sudah dihubungi?** + tanggal, Log berisi `[TEST] Klik WA`. Kosongkan lagi `BASE_URL_PELACAK` lalu jalankan WF1 untuk kembali ke link `wa.me` langsung.

**M2 – email & inbox**
1. Publish **WF2** dan **WF4**. Pada hari kerja dalam `JAM_KIRIM`, WF2 mengirim maks 3 email `[TEST]` ke `TEST_EMAIL`, berjarak 3–8 menit.
2. Balas salah satu email itu dari `TEST_EMAIL` → ≤5 menit kemudian notifikasi "Balasan sponsor" masuk ke `TEST_EMAIL`, kolom **Ada Balasan** tercentang.
3. Uji bounce: sementara ganti `TEST_EMAIL` ke alamat yang pasti tidak ada (mis. `tidak-ada-xq7z91@gmail.com`), tunggu satu email terkirim, lalu cek baris itu: Catatan berisi `[TEST] [Bounce …]` dan Email Tujuan pindah ke email berikutnya (atau Kanal pindah ke WA/Telepon). Kembalikan `TEST_EMAIL`.

**M3 – laporan**
1. Jalankan **HME WF6 · Laporan Mingguan** manual → laporan masuk ke `EMAIL_KADIV`.
2. Bagikan [PANDUAN_ANGGOTA.md](PANDUAN_ANGGOTA.md) ke anggota. Untuk memperkenalkan sistem ke staf & magang, ikuti naskah [DEMO.md](DEMO.md).
3. Publish **WF1**, **WF5**, **WF6**. Error Handler tidak perlu di-publish.

## 5. Go-live

1. Pastikan Config `PAUSE = FALSE`, `LINK_PROPOSAL` benar, email semua anggota terisi.
2. Jalankan **HME WF7 · Reset Data Uji** (mengembalikan baris yang tersentuh uji coba).
3. Ubah `TEST_MODE = FALSE`, lalu jalankan WF1 sekali (Link WA berpindah ke nomor asli).
4. `TANGGAL_MULAI_EMAIL` terisi otomatis saat email asli pertama terkirim; kuota pemanasan 10 → 20 → 30 → 40 email/hari per minggu.

## Operasional

| Kebutuhan | Caranya |
|---|---|
| Hentikan semua otomasi | Config `PAUSE = TRUE` |
| Ubah isi pesan | Edit sheet `Template`, lalu `PAKSA_BUAT_ULANG_DRAFT = TRUE` dan jalankan WF1 (flag kembali FALSE otomatis). Draft yang sudah diedit manusia ikut dibuat ulang |
| Buat ulang satu draft | Kosongkan sel Draft Pesan baris itu |
| Kecualikan perusahaan | Centang `Jangan Otomatis` |
| Wajibkan persetujuan ketua tim | `WAJIB_PERSETUJUAN = TRUE`, ketua mencentang `Disetujui` |
| Status "Mengirim" tertahan | Muncul di ringkasan Kadiv. Cek Gmail Terkirim: bila email sudah keluar, isi status `Terkirim` + centang Sudah dihubungi?; bila belum, set `Draft siap` |
| PC mati saat jadwal | WF1/WF5/WF6 menjalankan jadwal terakhir yang terlewat saat n8n hidup lagi. WF2 & WF4 lanjut sendiri |

### Mengubah kode workflow

Kode node Code ada di `workflows/src/*.js` (logika bersama di `lib.js`). Setelah mengubah:

```bash
docker run --rm -v "${PWD}:/w" -w /w python:3.12-slim python -I scripts/build_workflows.py
```

```bash
docker exec n8n n8n import:workflow --separate --input=/home/node/hme/workflows
```

```bash
docker restart n8n
```

Impor ulang menimpa editan di UI dan **menonaktifkan** workflow yang diimpor; Publish lagi setelahnya. Kredensial tetap tertaut (ID tetap). Jangan impor ulang kredensial: itu menghapus login Google.

Tes tanpa Google (butuh `data/` lokal):

```bash
docker run --rm -v "${PWD}:/w" -w /w python:3.12-slim sh -c "pip install -q openpyxl && python -I scripts/prepare_sheet.py --dump-json data/rows_python.json && python -I tests/export_rows.py"
```

```bash
docker exec -u root n8n sh -c "rm -rf /tmp/hme && mkdir -p /tmp/hme && chown node /tmp/hme"; docker cp workflows n8n:/tmp/hme/; docker cp tests n8n:/tmp/hme/; docker cp data/fixture.json n8n:/tmp/hme/; docker cp data/rows_python.json n8n:/tmp/hme/; docker exec n8n node /tmp/hme/tests/test_lib.js /tmp/hme/workflows/src/lib.js /tmp/hme/rows_python.json; docker exec n8n node /tmp/hme/tests/harness.js /tmp/hme/workflows /tmp/hme/fixture.json /tmp/hme/out
```

### Migrasi ulang dari Excel (jalur alternatif PRD §9)

`scripts/prepare_sheet.py` membuat `data/Sponsorship_HME_ready.xlsx` dari Excel asli, lengkap dengan kolom turunan dan sheet baru. Di Google Sheets: **File → Import → Upload → Replace spreadsheet** agar link sheet tetap sama, lalu ubah kolom TRUE/FALSE menjadi checkbox (Insert → Checkbox).

## Obsidian

Vault: `C:\Users\USER\Documents\Obsidian\HME` (lokasi diatur `OBSIDIAN_VAULT` di `.env`; di container terlihat sebagai `/home/node/obsidian`).

1. Buka Obsidian → **Open folder as vault** → pilih folder di atas. Mulai dari catatan **Beranda**.
2. Setelah kredensial Google tersambung, jalankan **HME WF8 · Sinkron Obsidian** sekali (±500 catatan dibuat), lalu Publish agar sinkron otomatis pukul 07:10 dan 17:10.
3. Tabel interaktif ada di `Sponsor.base` (fitur **Bases** bawaan Obsidian): semua perusahaan, follow up jatuh tempo, belum dihubungi, balasan/negosiasi, deal.

Aturan: ubah data di Google Sheet; di Obsidian, tulis catatan di bawah baris `%% n8n: ... %%` (bagian itu tidak pernah ditimpa). Catatan yang isinya tidak berubah tidak ditulis ulang. Jika nama perusahaan diganti di sheet, catatan pindah ke nama baru beserta bagian Catatan-nya, dan berkas lama berisi tautan "dipindah" (boleh dihapus).

Claude Code di folder proyek ini bisa membaca seluruh vault dan menulis di `Claude/` (diatur di `.claude/settings.local.json`).

Vault berisi nama & nomor kontak pribadi. Jangan sinkronkan ke layanan atau perangkat yang tidak disetujui divisi.

## Webhook publik (nanti, opsional)

Untuk pelacak klik dari HP anggota, n8n harus bisa diakses dari internet (selama PC menyala):

1. Pasang `cloudflared`, buat **named tunnel** ke `http://localhost:5678` dengan domain Anda (quick tunnel `trycloudflare.com` berganti URL setiap restart).
2. Di `.env`: `WEBHOOK_URL=https://n8n.domain-anda.com/` → `docker compose up -d`.
3. Config `BASE_URL_PELACAK = https://n8n.domain-anda.com` → jalankan WF1. Link WA berikutnya menjadi link pelacak dan klik tercatat otomatis.

## Daftar workflow

| Workflow | Jadwal | Fungsi |
|---|---|---|
| WF0 · Siapkan Label Gmail | manual, sekali | Membuat label `Sponsor/Tim 1–6`, `Sponsor/Belum Terpetakan` |
| WF1 · Siapkan Draft | 06:00 tiap hari + manual | ID & kolom turunan, draft dari Template, Link WA, sinkron status |
| WF2 · Kirim Email Pertama | tiap 5 menit Sen–Jum | 1 email per run dalam JAM_KIRIM, kuota pemanasan, jeda acak |
| WF3 · Pelacak Klik WA | webhook `/webhook/wa` | Catat klik pertama, redirect ke wa.me |
| WF4 · Pantau Inbox | poll 5 menit | Bounce, balasan + notifikasi, OOO, belum terpetakan |
| WF5 · Digest Pagi | 07:00 Sen–Jum + manual | Tugas per anggota + ringkasan Kadiv |
| WF6 · Laporan Mingguan | Senin 08:00 + manual | Laporan ke EMAIL_KADIV |
| WF7 · Reset Data Uji | manual | Mengembalikan baris uji sebelum go-live |
| WF8 · Sinkron Obsidian | 07:10 & 17:10 + manual | Catatan per perusahaan/anggota/hari + dashboard ke vault Obsidian |
| WF9 · Tes Lingkungan | manual | Cek secret, $env, zona waktu, tulis & baca vault |
| Error Handler | otomatis | Email ke Kadiv + Log saat workflow lain error |
