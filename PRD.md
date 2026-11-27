# PRD — Otomasi Reach Out Sponsor HME ITB 2026/2027

> **Untuk Claude Code:** Baca seluruh dokumen ini sebelum mulai. Kerjakan per milestone (§10), jangan lompat. Sebelum Milestone 1, tanyakan dulu semua poin di §12 (Keputusan Terbuka) kepada user. Semua teks yang dilihat sponsor/anggota memakai **Bahasa Indonesia**. Zona waktu selalu **Asia/Jakarta (WIB)**.

---

## 1. Latar Belakang

Divisi Ekstrakampus HME ITB (Himpunan Mahasiswa Elektroteknik ITB) mencari sponsor untuk program kerja kepengurusan **BP "BERKARYA" 2026/2027**. Saat ini ada:

- **Database ±1.223 perusahaan** dalam file Excel `Kontak_Sponsorship_HME_2026_Pembagian.xlsx` (sudah diberi prioritas, tim, dan PIC).
- **22 orang**: 6 staf (ketua tim) + 16 magang, dibagi ke 6 tim per sektor.
- Proposal sponsorship (PDF, ±23 MB — terlalu besar untuk lampiran; akan dibagikan sebagai **link Google Drive**).
- Akun Gmail khusus: **`akun-sistem@example.com`** (baru dibuat).
- n8n akan di-*self-host* dengan **Docker** di PC user (Windows + Docker Desktop).

## 2. Tujuan

1. **Mengotomasi reach out pertama** supaya staf/magang tidak menghabiskan waktu menyalin nomor, menulis ulang pesan, dan mencatat manual.
2. **Mencatat otomatis** kontak pertama (centang "Sudah dihubungi?" + tanggal) sehingga beban administratif minimal.
3. **Mengingatkan** setiap PIC setiap pagi: pesan WA yang perlu dikirim, follow up yang jatuh tempo, dan balasan email baru.
4. **Tetap melibatkan manusia** untuk follow up, membalas, negosiasi, dan deal (keseimbangan antara otomasi dan peran staf/magang).

### Non-goals (JANGAN dibangun)
- ❌ Mengirim WhatsApp otomatis lewat gateway tidak resmi (WAHA, Evolution API, Baileys, dll.) — risiko nomor diblokir.
- ❌ Follow up otomatis (FU1/FU2 tetap dikirim manusia).
- ❌ Membalas sponsor secara otomatis / AI auto-reply.
- ❌ Mengubah kolom **Hasil** secara otomatis (diisi manusia), kecuali status teknis bounce (lihat WF4).
- ❌ Mengirim email otomatis ke kontak **Prioritas 1** (alumni & mitra lama) — staf menghubungi langsung.

## 3. Pengguna & Peran

| Peran | Jumlah | Tugas |
|---|---|---|
| **Kadiv (Alfin)** | 1 | Admin n8n & sheet, pantau dashboard, terima laporan mingguan |
| **Staf / Ketua Tim** | 6 | Menghubungi Prioritas 1, membalas email masuk timnya, negosiasi & deal, pantau progres tim |
| **Magang** | 16 | Kirim pesan WA pertama (1 klik dari digest), FU1 & FU2, pantau balasan WA, isi kolom Hasil |
| **n8n** | — | Siapkan draft, kirim email pertama, catat kontak pertama, deteksi bounce & balasan, kirim digest & laporan |

### Tim (sudah ditetapkan di database)
| Tim | Ketua | Magang |
|---|---|---|
| Tim 1 – Energi & Tambang | Ketua Tim 1 | 4 magang |
| Tim 2 – Telko & Elektronik | Ketua Tim 2 | 2 magang |
| Tim 3 – Bank, Keuangan & BUMN | Ketua Tim 3 | 4 magang |
| Tim 4 – Manufaktur, Otomotif & Material | Ketua Tim 4 | 3 magang |
| Tim 5 – FnB & Consumer | Ketua Tim 5 | 1 magang |
| Tim 6 – Startup, Digital, Media & Lainnya | Ketua Tim 6 | 2 magang |

## 4. Arsitektur

```
 Google Sheets (database, config, template, log, dashboard)
        ▲   │
        │   ▼
 ┌──────────────── n8n (Docker, localhost:5678) ────────────────┐
 │ WF1 Siapkan Draft   WF2 Kirim Email   WF3 Pelacak Klik WA     │
 │ WF4 Pantau Inbox    WF5 Digest Pagi   WF6 Laporan Mingguan    │
 └──────────────────────────────────────────────────────────────┘
        │                    │                     │
   Gmail sponsorship    wa.me (dibuka manusia)   Notifikasi ke anggota
   (kirim & baca)       via link pelacak          (email / Telegram — §12)
```

- **Runtime:** n8n self-hosted, image `n8nio/n8n`, Docker Compose, `GENERIC_TIMEZONE=Asia/Jakarta`, `TZ=Asia/Jakarta`.
- **Database:** Google Sheets milik akun `akun-sistem@example.com` (dibagikan ke anggota).
- **Email:** Gmail node (OAuth2) dari akun sponsorship.
- **AI (opsional, §12):** OpenRouter via HTTP Request node untuk personalisasi 1–2 kalimat pembuka.
- **Webhook publik (untuk WF3):** Cloudflare Tunnel (`cloudflared`) atau VPS; set `WEBHOOK_URL` di n8n.

## 5. Data Model (Google Sheets)

**Wajib:** akses kolom **berdasarkan nama header**, bukan huruf kolom (urutan kolom bisa berubah).

### 5.1 Sheet `Database` (rename dari `Sheet1` saat migrasi)

Kolom yang **sudah ada** (jangan diubah maknanya):

| Kolom | Isi | Diisi oleh |
|---|---|---|
| No | Nomor urut ("1.") | — |
| Company | Nama perusahaan | — |
| Prioritas | `1` / `2` / `3` / `Tidak aktif` | Admin |
| Tim | Nama tim | Admin |
| PIC | Nama anggota (dropdown) | Admin |
| Gelombang | `1` / `2` / `Cadangan` / `-` | Admin |
| Sudah dihubungi? | Checkbox | **n8n (WF2/WF3)** atau manusia |
| Tgl Dihubungi | Tanggal | **n8n (WF2/WF3)** atau manusia |
| Follow Up 1 | Checkbox | Manusia |
| Follow Up 2 | Checkbox | Manusia |
| Tgl Follow Up Terakhir | Tanggal | Manusia |
| Follow Up Berikutnya | **Formula** `=IF(OR(G<>TRUE,M<>"",H=""),"",WORKDAY(MAX(H,K),IF(J=TRUE,5,IF(LEFT(S,2)="Ya",3,5))))` — **jangan ditimpa** | Formula |
| Hasil | `Negosiasi`/`Deal`/`Ditolak`/`Tidak merespons`/`Kontak tidak valid` | Manusia (n8n hanya boleh set `Kontak tidak valid` saat semua email bounce & tidak ada nomor) |
| Bentuk Sponsor | `Dana`/`In-kind`/`Dana + In-kind`/`Media partner`/`Lainnya` | Manusia |
| Nilai (Rp) | Angka | Manusia |
| Update | Catatan bebas | Manusia |
| Kontak (Nomor – Nama/Jabatan) | Teks bebas, bisa multi-baris, mis. `0811-xxx (Pak Budi – Direktur)`; baris setelah `— kontak lain:` = kontak tambahan | Sumber data |
| Email | Satu atau lebih email, dipisah baris baru | Sumber data |
| Alumni HME | `Ya (EL'98)` / `Ya (HME ITB)` / `Bukan` / kosong | Sumber data |
| Riwayat Sponsor HME | Kegiatan HME yang pernah didukung | Sumber data |
| Catatan | Catatan data (resign, nomor salah, dll.) | Sumber data |
| Sektor, Sumber | Info tambahan | Sumber data |

Kolom **baru** untuk otomasi (tambahkan di kanan, buat lewat skrip migrasi — §9):

| Kolom | Isi |
|---|---|
| ID | ID stabil, mis. `HME-0001` (tidak berubah walau baris diurutkan) |
| Nama Kontak | Nama orang yang dituju (hasil parsing awal dari kolom Kontak; boleh dikoreksi manusia) |
| Nomor WA | Nomor HP pertama yang valid, dinormalisasi ke format `628xxxxxxxxx` |
| Email Tujuan | Email pertama yang valid |
| Kanal | `WA` / `Email` / `Telepon` / `Tidak ada kontak` (aturan §6.1) |
| Segmen Template | `alumni` / `mitra_lama` / `umum` |
| Draft Subjek | Subjek email |
| Draft Pesan | Isi pesan (email atau WA) |
| Link WA | Link pelacak WF3 (atau `wa.me` langsung jika tanpa webhook publik) |
| Status Otomasi | `Belum disiapkan` / `Draft siap` / `Mengirim` / `Terkirim` / `Bounce` / `Dilewati` / `Manual (P1)` |
| Gmail Thread ID | ID thread email pertama |
| Ada Balasan | Checkbox (diisi WF4) |
| Tgl Balasan | Tanggal balasan email pertama |
| Jangan Otomatis | Checkbox — kalau dicentang, n8n melewati baris ini |

### 5.2 Sheet `Anggota` (baru)
| Nama (sama persis dengan dropdown PIC) | Nama Lengkap | Peran (`Staf`/`Magang`/`Kadiv`) | Tim | Email | Telegram Chat ID (opsional) | Aktif (checkbox) |

### 5.3 Sheet `Template` (baru)
| Kode | Kanal | Segmen | Subjek | Isi |
Placeholder yang didukung: `{{sapaan}}`, `{{nama_kontak}}`, `{{perusahaan}}`, `{{nama_pengirim}}`, `{{jabatan_pengirim}}`, `{{link_proposal}}`, `{{riwayat}}`, `{{kalimat_personal}}`.

### 5.4 Sheet `Config` (baru, key–value)
| Key | Default | Keterangan |
|---|---|---|
| PAUSE | FALSE | **Kill switch** — semua workflow berhenti jika TRUE |
| TEST_MODE | TRUE | Semua email dikirim ke `TEST_EMAIL`, link WA ke `TEST_WA` |
| TEST_EMAIL | (email Alfin) | |
| TEST_WA | (nomor Alfin) | |
| LINK_PROPOSAL | (link Drive) | Akses "Siapa saja yang memiliki link: Viewer" |
| TANGGAL_MULAI_EMAIL | (tanggal email pertama dikirim) | Dasar jadwal pemanasan |
| KUOTA_EMAIL | `1:10,2:20,3:30,4:40` | Minggu ke-n sejak mulai : maks email/hari |
| JAM_KIRIM | `09:00-15:00` | Hanya Senin–Jumat |
| JEDA_EMAIL_MENIT | `3-8` | Jeda acak antar email |
| WA_PER_ORANG_PER_HARI | 5 | Jumlah pesan WA pertama per PIC per hari di digest |
| KANAL_PRIORITAS | WA | Jika baris punya nomor HP **dan** email |
| AI_PERSONALISASI | FALSE | Aktifkan kalimat personal via OpenRouter |
| EMAIL_KADIV | | Penerima laporan |

### 5.5 Sheet `Log` (baru, append-only)
| Timestamp | Workflow | ID | Company | Event | Detail |

### 5.6 Sheet `Pembagian PIC` & `Keterangan`
Sudah ada (dashboard formula & panduan). **Jangan dihapus.** Pastikan formulanya tetap jalan setelah migrasi ke Google Sheets.

## 6. Aturan Bisnis

### 6.1 Penentuan Kanal
1. `Jangan Otomatis` = TRUE atau `Prioritas` = `Tidak aktif` → `Dilewati`.
2. `Prioritas` = `1` → `Status Otomasi = Manual (P1)`; draft tetap disiapkan (WF1) untuk staf, **tidak pernah** dikirim otomatis.
3. Ada **nomor HP** (awalan `08`, `628`, `+628`) dan ada email → pakai `KANAL_PRIORITAS`.
4. Hanya nomor HP → `WA`. Hanya email → `Email`.
5. Hanya nomor kantor (`021…`, `022…`, `(0xx)`) → `Telepon` (masuk digest sebagai tugas telepon).
6. Tidak ada keduanya → `Tidak ada kontak`.

### 6.2 Normalisasi nomor
- Buang spasi, tanda hubung, titik, kurung. `08…` → `628…`; `+62…` → `62…`.
- Nomor HP valid: diawali `628`, total 10–15 digit.
- Ambil nomor HP **pertama** di kolom Kontak; nama di dalam kurung setelahnya jadi `Nama Kontak`.

### 6.3 Segmen template
- `Alumni HME` diawali "Ya" → `alumni`
- `Riwayat Sponsor HME` tidak kosong → `mitra_lama`
- Lainnya → `umum`
- Sapaan: kalau `Nama Kontak` mengandung "Pak/Bapak/Bu/Ibu/Kak" pakai apa adanya; kalau kosong → "Bapak/Ibu tim {{perusahaan}}".

### 6.4 Siapa yang diproses
Hanya baris dengan **PIC terisi**, `Sudah dihubungi?` = FALSE, dan `Status Otomasi` ∈ {`Belum disiapkan`, `Draft siap`}. Prioritas 3 tanpa PIC **tidak** diproses.

### 6.5 Pengirim email
- From name: `{{Nama Lengkap PIC}} – HME ITB` (dari sheet `Anggota`), alamat tetap `akun-sistem@example.com`.
- Tanda tangan: nama lengkap PIC, "Divisi Ekstrakampus HME ITB", Instagram/website HME (dari Config).
- **Tanpa lampiran**; proposal sebagai link. Tanpa URL shortener.
- Kirim ke `Email Tujuan` saja (bukan semua email di sel).

## 7. Workflow

### WF1 — Siapkan Draft
- **Trigger:** Schedule tiap hari 06:00 WIB + Manual trigger.
- **Langkah:** Baca `Config` (stop jika PAUSE) → baca `Database` → filter §6.4 → tentukan Kanal, Nomor WA, Email Tujuan, Nama Kontak, Segmen (§6.1–6.3) bila masih kosong → render template dari sheet `Template` → (opsional) panggil OpenRouter untuk `{{kalimat_personal}}` (maks 2 kalimat, tanpa klaim faktual baru, temperature ≤ 0.4) → buat `Link WA` (§WF3) → tulis kembali ke baris (update by `ID`) → `Status Otomasi = Draft siap` (atau `Manual (P1)`) → log.
- **Acceptance:** idempotent (jalan 2× tidak menggandakan apa pun); tidak menimpa draft yang sudah diedit manusia jika `Status Otomasi = Draft siap` (kecuali dipaksa via kolom/flag).

### WF2 — Kirim Email Pertama
- **Trigger:** Schedule tiap 15 menit; hanya Senin–Jumat dalam `JAM_KIRIM`.
- **Langkah:** Cek PAUSE → hitung kuota hari ini dari `KUOTA_EMAIL` & `TANGGAL_MULAI_EMAIL` dikurangi email terkirim hari ini (dari `Log`) → ambil **1 baris** antrean (`Kanal = Email`, `Status Otomasi = Draft siap`, Prioritas ≠ 1, urut Gelombang lalu No) → **kunci**: set `Status Otomasi = Mengirim` → kirim via Gmail (TEST_MODE → ke TEST_EMAIL dengan subjek berawalan `[TEST]`) → simpan `Gmail Thread ID` → set `Sudah dihubungi? = TRUE`, `Tgl Dihubungi = hari ini`, `Status Otomasi = Terkirim` → beri label Gmail sesuai Tim → log → tunggu jeda acak `JEDA_EMAIL_MENIT` sebelum kirim berikutnya dalam run yang sama (atau 1 email per run).
- **Error:** kalau gagal kirim → kembalikan `Status Otomasi = Draft siap`, log error, jangan retry lebih dari 2×/hari per baris.
- **Acceptance:** tidak pernah mengirim 2× ke baris yang sama; tidak pernah melewati kuota harian; tidak mengirim di luar jam/hari kerja; tidak pernah mengirim ke Prioritas 1.

### WF3 — Pelacak Klik WA
- **Trigger:** Webhook `GET /webhook/wa?id={ID}&t={token}`; `token` = 16 karakter pertama HMAC-SHA256(`ID`, secret di env `HME_LINK_SECRET`).
- **Langkah:** Validasi token → cari baris by `ID` → jika belum: set `Sudah dihubungi? = TRUE`, `Tgl Dihubungi = hari ini`, `Status Otomasi = Terkirim` → log → **HTTP 302** ke `https://wa.me/{Nomor WA}?text={Draft Pesan url-encoded}` (TEST_MODE → nomor TEST_WA).
- **Catatan:** pencatatan terjadi saat link diklik (asumsi pesan dikirim). Manusia bisa menghapus centang jika batal.
- **Tanpa webhook publik:** Link WA langsung `wa.me/...` dan magang mencentang manual (fallback).
- **Acceptance:** token salah → 403 tanpa mengubah data; klik berulang tidak mengubah tanggal pertama.

### WF4 — Pantau Inbox Sponsorship
- **Trigger:** Gmail Trigger (poll tiap 5 menit) di akun sponsorship.
- **Bounce** (pengirim `mailer-daemon`/`postmaster`, atau subjek "Delivery Status Notification"): cocokkan ke baris via thread/alamat → `Status Otomasi = Bounce`, tambah ke `Catatan` → jika ada email lain di kolom Email: isi `Email Tujuan` dengan email berikutnya, `Status Otomasi = Draft siap`, `Sudah dihubungi? = FALSE` (akan dikirim ulang WF2) → jika tidak ada email lain & tidak ada nomor: `Hasil = Kontak tidak valid`.
- **Balasan:** cocokkan `threadId` dengan `Gmail Thread ID` → `Ada Balasan = TRUE`, `Tgl Balasan` → label Gmail tim → notifikasi ke **PIC + ketua tim** berisi perusahaan, cuplikan 300 karakter, link ke thread Gmail.
- **Auto-reply/OOO:** deteksi sederhana (subjek "Automatic reply", "Out of Office", "Balasan otomatis") → hanya log, tidak dianggap balasan.
- **Acceptance:** setiap balasan hanya memicu 1 notifikasi; email yang tidak cocok dengan baris mana pun diberi label `Belum Terpetakan` dan dilaporkan di digest Kadiv.

### WF5 — Digest Pagi
- **Trigger:** Senin–Jumat 07:00 WIB.
- **Per anggota aktif**, kirim 1 pesan berisi:
  1. **Pesan WA pertama hari ini** — maks `WA_PER_ORANG_PER_HARI` baris (`Kanal = WA`, `Status Otomasi = Draft siap`, PIC = dia): nama perusahaan, nama kontak, **Link WA**.
  2. **Telepon** — baris `Kanal = Telepon` miliknya (maks 3).
  3. **Follow up jatuh tempo** — `Follow Up Berikutnya ≤ hari ini`: perusahaan, kontak, tanggal kontak terakhir, FU ke berapa.
  4. **Balasan email baru** (khusus staf/ketua tim untuk timnya).
  5. Link ke Google Sheet (difilter per PIC jika memungkinkan).
- Lewati anggota yang tidak punya tugas hari itu.
- **Kadiv** mendapat ringkasan: total tugas per orang, siapa yang punya follow up menumpuk (> 5), email `Belum Terpetakan`, error dari `Log`.

### WF6 — Laporan Mingguan
- **Trigger:** Senin 08:00 WIB → ke `EMAIL_KADIV`.
- Isi: jumlah dihubungi minggu ini (email vs WA), balasan, negosiasi, deal + total nilai, ditolak, bounce; per tim dan per orang; 5 PIC paling aktif; kuota email terpakai.

## 8. Template Pesan Awal (isi ke sheet `Template`)

### `email_umum`
**Subjek:** Pengajuan Kerja Sama Sponsorship HME ITB × {{perusahaan}}

```
Yth. {{sapaan}},

Perkenalkan, saya {{nama_pengirim}} dari Divisi Ekstrakampus Himpunan Mahasiswa Elektroteknik Institut Teknologi Bandung (HME ITB).
{{kalimat_personal}}
HME ITB, yang telah berdiri sejak 1949, melalui kepengurusan BP "BERKARYA" 2026/2027 sedang membuka kerja sama sponsorship untuk rangkaian program kerja kami di bidang pengembangan mahasiswa, industri & karier, riset, dan pengabdian masyarakat.

Kerja sama ini dapat menjadi sarana employer branding dan brand awareness bagi {{perusahaan}} di kalangan 500+ mahasiswa aktif dan 2.000+ alumni Teknik Elektro ITB. Sebelumnya kami telah bekerja sama dengan PLN, Telkomsel, ABB, Google Cloud, dan LPS.

Proposal lengkap beserta pilihan paket sponsorship dapat diakses di: {{link_proposal}}

Kami sangat terbuka untuk berdiskusi lebih lanjut, termasuk penyesuaian bentuk kerja sama. Apabila email ini bukan ditujukan ke bagian yang tepat, kami mohon kesediaan Bapak/Ibu untuk meneruskannya ke divisi terkait (CSR/Marketing/HR).

Terima kasih atas perhatian Bapak/Ibu.

Hormat kami,
{{nama_pengirim}}
{{jabatan_pengirim}}
HME ITB
```

### `wa_umum`
```
Selamat {{waktu}}, {{sapaan}}. Mohon maaf mengganggu waktunya.

Perkenalkan, saya {{nama_pengirim}} dari Divisi Ekstrakampus HME ITB (Himpunan Mahasiswa Elektroteknik ITB). Izin bertanya, apakah kontak ini dapat melayani pengajuan kerja sama sponsorship atau CSR {{perusahaan}}? Jika bukan, kami mohon arahan ke kontak yang tepat.

Saat ini HME ITB BP "BERKARYA" 2026/2027 sedang membuka kerja sama sponsorship untuk program kerja kami, dengan jangkauan 500+ mahasiswa dan 2.000+ alumni Teknik Elektro ITB. Proposal lengkap: {{link_proposal}}

Terima kasih banyak 🙏
{{nama_pengirim}} – HME ITB
```

### `wa_alumni` (untuk Prioritas 1 — draft untuk staf, tidak dikirim otomatis)
```
Selamat {{waktu}}, {{sapaan}}. Mohon maaf mengganggu waktunya.

Perkenalkan, saya {{nama_pengirim}}, mahasiswa Teknik Elektro ITB dari Divisi Ekstrakampus HME ITB. Izin menghubungi {{sapaan_singkat}} terkait {{perusahaan}}.

HME ITB BP "BERKARYA" 2026/2027 sedang membuka kerja sama sponsorship untuk program kerja kami. Kami berharap {{perusahaan}} dapat menjadi bagian dari perjalanan HME tahun ini — melalui kerja sama ini, {{perusahaan}} mendapatkan eksposur ke 500+ mahasiswa aktif dan jejaring 2.000+ alumni, sekaligus akses awal ke talenta untuk magang maupun rekrutmen.

Apakah {{sapaan_singkat}} berkenan membantu menyampaikan proposal kami ke pihak terkait, atau mengarahkan kami ke PIC yang tepat? Proposal: {{link_proposal}}

Terima kasih banyak 🙏
{{nama_pengirim}} – HME ITB
```

### `wa_mitra_lama`
Seperti `wa_umum`, ditambah paragraf: *"Pertama-tama, kami mengucapkan terima kasih atas dukungan {{perusahaan}} pada kegiatan HME sebelumnya ({{riwayat}}). Pada kepengurusan tahun ini, kami berharap dapat melanjutkan kemitraan tersebut."*

`{{waktu}}` = pagi (<11.00) / siang (<15.00) / sore — dihitung saat digest dibuat.

## 9. Migrasi Data (Milestone 0)

Buat skrip Python `scripts/prepare_sheet.py` yang:
1. Membaca `data/Kontak_Sponsorship_HME_2026_Pembagian.xlsx`.
2. Rename `Sheet1` → `Database`; menambah kolom otomasi (§5.1) di kanan; mengisi `ID`, `Nama Kontak`, `Nomor WA`, `Email Tujuan`, `Kanal`, `Segmen Template` dengan aturan §6; `Status Otomasi = Belum disiapkan` (atau `Manual (P1)` / `Dilewati`).
3. Menambah sheet `Anggota` (22 nama + Kadiv, kolom email kosong untuk diisi user), `Template` (§8), `Config` (§5.4), `Log` (header saja).
4. Menyimpan ke `data/Sponsorship_HME_ready.xlsx` dan mencetak ringkasan (jumlah per Kanal, jumlah nomor yang gagal diparse).

Lalu user meng-upload ke Google Drive akun sponsorship → **Buka dengan Google Spreadsheet** → cek checkbox, dropdown, dan formula `Follow Up Berikutnya` & dashboard masih jalan (perbaiki jika perlu, mis. sisipkan ulang checkbox di Google Sheets).

## 10. Milestone

| # | Isi | Selesai jika |
|---|---|---|
| **M0** | `docker-compose.yml` (sudah ada), `.env.example`, skrip migrasi §9, `docs/SETUP.md` (langkah OAuth Google, upload sheet, kredensial n8n) | Sheet siap di Google Sheets; n8n bisa baca & tulis 1 baris uji |
| **M1** | WF1 + WF3 + WF5 (WA & digest) | Dengan TEST_MODE, Alfin menerima digest berisi link WA; klik link → WA terbuka dengan pesan terisi & sheet tercatat |
| **M2** | WF2 + WF4 (email & inbox) | Dengan TEST_MODE, 3 email uji terkirim ke TEST_EMAIL dalam jam kerja, balasan uji memicu notifikasi, bounce uji tertangani |
| **M3** | WF6 + penyempurnaan + panduan anggota | Laporan mingguan terkirim; `docs/PANDUAN_ANGGOTA.md` (1 halaman) siap dibagikan |
| **Go-live** | `TEST_MODE = FALSE`, mulai kuota minggu 1 | Disetujui Alfin |

## 11. Kebutuhan Non-Fungsional

- **Keamanan:** kredensial hanya di n8n Credentials / `.env` (tidak di-commit). `data/` dan `*.xlsx` masuk `.gitignore` (berisi data pribadi kontak).
- **Idempotensi:** setiap update berbasis `ID`; status `Mengirim` sebagai kunci.
- **Kill switch:** semua workflow memeriksa `Config.PAUSE` di awal.
- **Observabilitas:** setiap aksi penting masuk sheet `Log`; error workflow dikirim ke email Kadiv (Error Trigger workflow).
- **Batas Google:** hindari membaca/menulis per sel dalam loop besar — baca sekali, tulis batch.
- **Gmail OAuth:** OAuth consent screen di Google Cloud **harus berstatus "In production"** (bukan Testing), kalau tidak token kedaluwarsa tiap 7 hari.
- **Portabilitas:** semua workflow diekspor sebagai JSON di `workflows/` agar bisa dipindah ke VPS.
- **Bahasa:** semua pesan ke sponsor & anggota dalam Bahasa Indonesia yang sopan dan formal.

## 12. Keputusan Terbuka (tanyakan ke user sebelum M1)

1. **Kanal notifikasi anggota:** email (paling sederhana, butuh email tiap anggota) atau bot Telegram (butuh chat ID tiap anggota)? LINE Notify sudah tidak tersedia.
2. **Webhook publik untuk WF3:** pakai Cloudflare Tunnel sekarang, atau mulai dengan link `wa.me` langsung (centang manual) dulu?
3. **Personalisasi AI (OpenRouter):** aktif atau tidak di awal? Model apa?
4. **KANAL_PRIORITAS** untuk baris yang punya nomor HP dan email: WA atau Email?
5. **Link proposal** Google Drive & tautan Instagram/website HME untuk tanda tangan.
6. Apakah email pertama Prioritas 2 perlu **persetujuan per batch** oleh ketua tim sebelum WF2 mengirim (tambah checkbox `Disetujui`)?

## 13. Struktur Repo yang Diharapkan

```
n8n-hme/
├─ PRD.md                    ← dokumen ini
├─ CLAUDE.md                 ← ringkasan aturan kerja untuk Claude Code
├─ docker-compose.yml
├─ .env.example
├─ .gitignore                ← data/, *.xlsx, .env
├─ data/                     ← file Excel (tidak di-commit)
├─ scripts/prepare_sheet.py
├─ workflows/                ← WF1..WF6 + error-handler (.json, siap import)
└─ docs/
   ├─ SETUP.md
   └─ PANDUAN_ANGGOTA.md
```

## 14. Cara Memasang Workflow ke n8n

- **Opsi A (disarankan):** buat API key di n8n (**Settings → n8n API → Create an API key**), simpan sebagai `N8N_API_KEY` di `.env`, lalu Claude Code membuat/memperbarui workflow lewat REST API `http://localhost:5678/api/v1/workflows`.
- **Opsi B:** Claude Code menulis file JSON di `workflows/`, user meng-import lewat n8n (**Workflows → Import from file**).
- Kredensial (Google Sheets, Gmail, OpenRouter) **dibuat manual oleh user di UI n8n**; workflow merujuk kredensial berdasarkan nama: `Google HME`, `Gmail HME`, `OpenRouter HME`.
