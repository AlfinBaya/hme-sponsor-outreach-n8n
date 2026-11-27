#!/usr/bin/env python3
"""Migrasi database sponsor HME ke format siap-otomasi (PRD §9).

Membaca Excel asli, lalu:
  1. rename sheet `Sheet1` -> `Database` (rumus di `Pembagian PIC` ikut diperbarui);
  2. menambah kolom otomasi (§5.1) di kanan dan mengisinya dengan aturan §6;
  3. menambah sheet `Anggota`, `Template`, `Config`, `Log`;
  4. menyimpan ke data/Sponsorship_HME_ready.xlsx dan mencetak ringkasan.

Python tidak wajib terpasang di PC — jalankan lewat Docker dari folder proyek:
  docker run --rm -v "${PWD}:/w" -w /w python:3.12-slim sh -c "pip install -q openpyxl && python -I scripts/prepare_sheet.py"

Logika parsing di sini HARUS sama dengan workflows/src/lib.js (diuji silang oleh tests/test_lib.js).
"""
from __future__ import annotations

import argparse
import collections
import copy
import json
import re
import sys
from pathlib import Path

import openpyxl
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_IN = ROOT / "data" / "Sistem_Kontak_Sponsorship_HME_2026.xlsx"
DEFAULT_OUT = ROOT / "data" / "Sponsorship_HME_ready.xlsx"

KOLOM_KONTAK = "Kontak (Nomor – Nama/Jabatan)"
KOLOM_BARU = [
    ("ID", 11), ("Nama Kontak", 22), ("Nomor WA", 16), ("Email Tujuan", 30), ("Kanal", 12),
    ("Segmen Template", 14), ("Draft Subjek", 30), ("Draft Pesan", 50), ("Link WA", 30),
    ("Status Otomasi", 16), ("Gmail Thread ID", 18), ("Ada Balasan", 11), ("Tgl Balasan", 12),
    ("Jangan Otomatis", 11), ("Disetujui", 10),
]
STATUS_LIST = ["Belum disiapkan", "Draft siap", "Mengirim", "Terkirim", "Bounce", "Dilewati", "Manual (P1)"]
KANAL_LIST = ["WA", "Email", "Telepon", "Tidak ada kontak"]
SEGMEN_LIST = ["alumni", "mitra_lama", "umum"]

# ----------------------------------------------------------------- isi sheet baru
TTD_EMAIL = "Hormat kami,\n{{nama_pengirim}}\n{{jabatan_pengirim}}\nHME ITB\n{{tautan_hme}}"
P_MITRA = ("Pertama-tama, kami mengucapkan terima kasih atas dukungan {{perusahaan}} pada kegiatan HME sebelumnya "
           "({{riwayat}}). Pada kepengurusan tahun ini, kami berharap dapat melanjutkan kemitraan tersebut.")
P_EMAIL_INTI = (
    "HME ITB, yang telah berdiri sejak 1949, melalui kepengurusan BP \"BERKARYA\" 2026/2027 sedang membuka kerja sama "
    "sponsorship untuk rangkaian program kerja kami di bidang pengembangan mahasiswa, industri & karier, riset, dan "
    "pengabdian masyarakat.\n\n"
    "Kerja sama ini dapat menjadi sarana employer branding dan brand awareness bagi {{perusahaan}} di kalangan 500+ "
    "mahasiswa aktif dan 2.000+ alumni Teknik Elektro ITB. Sebelumnya kami telah bekerja sama dengan PLN, Telkomsel, "
    "ABB, Google Cloud, dan LPS.\n\n"
    "Proposal lengkap beserta pilihan paket sponsorship dapat diakses di: {{link_proposal}}\n\n"
    "Kami sangat terbuka untuk berdiskusi lebih lanjut, termasuk penyesuaian bentuk kerja sama. Apabila email ini "
    "bukan ditujukan ke bagian yang tepat, kami mohon kesediaan Bapak/Ibu untuk meneruskannya ke divisi terkait "
    "(CSR/Marketing/HR).\n\n"
    "Terima kasih atas perhatian Bapak/Ibu.\n\n"
)
P_EMAIL_PEMBUKA = (
    "Yth. {{sapaan}},\n\n"
    "Perkenalkan, saya {{nama_pengirim}} dari Divisi Ekstrakampus Himpunan Mahasiswa Elektroteknik Institut Teknologi "
    "Bandung (HME ITB).\n{{kalimat_personal}}\n\n"
)
P_WA_PEMBUKA = (
    "Selamat {{waktu}}, {{sapaan}}. Mohon maaf mengganggu waktunya.\n\n"
    "Perkenalkan, saya {{nama_pengirim}} dari Divisi Ekstrakampus HME ITB (Himpunan Mahasiswa Elektroteknik ITB). "
    "Izin bertanya, apakah kontak ini dapat melayani pengajuan kerja sama sponsorship atau CSR {{perusahaan}}? "
    "Jika bukan, kami mohon arahan ke kontak yang tepat.\n\n"
)
P_WA_INTI = (
    "Saat ini HME ITB BP \"BERKARYA\" 2026/2027 sedang membuka kerja sama sponsorship untuk program kerja kami, "
    "dengan jangkauan 500+ mahasiswa dan 2.000+ alumni Teknik Elektro ITB. Proposal lengkap: {{link_proposal}}\n\n"
    "Terima kasih banyak \U0001F64F\n{{nama_pengirim}} – HME ITB"
)
SUBJEK_UMUM = "Pengajuan Kerja Sama Sponsorship HME ITB × {{perusahaan}}"

TEMPLATES = [
    # Kode, Kanal, Segmen, Subjek, Isi
    ("email_umum", "Email", "umum", SUBJEK_UMUM, P_EMAIL_PEMBUKA + P_EMAIL_INTI + TTD_EMAIL),
    ("email_mitra_lama", "Email", "mitra_lama", SUBJEK_UMUM, P_EMAIL_PEMBUKA + P_MITRA + "\n\n" + P_EMAIL_INTI + TTD_EMAIL),
    ("email_alumni", "Email", "alumni", "Permohonan Dukungan Sponsorship HME ITB × {{perusahaan}}",
     "Yth. {{sapaan}},\n\n"
     "Perkenalkan, saya {{nama_pengirim}}, mahasiswa Teknik Elektro ITB dari Divisi Ekstrakampus Himpunan Mahasiswa "
     "Elektroteknik ITB (HME ITB). Izin menghubungi {{sapaan_singkat}} terkait {{perusahaan}}.\n{{kalimat_personal}}\n\n"
     "HME ITB BP \"BERKARYA\" 2026/2027 sedang membuka kerja sama sponsorship untuk program kerja kami. Kami berharap "
     "{{perusahaan}} dapat menjadi bagian dari perjalanan HME tahun ini — melalui kerja sama ini, {{perusahaan}} "
     "mendapatkan eksposur ke 500+ mahasiswa aktif dan jejaring 2.000+ alumni, sekaligus akses awal ke talenta untuk "
     "magang maupun rekrutmen.\n\n"
     "Apakah {{sapaan_singkat}} berkenan membantu menyampaikan proposal kami ke pihak terkait, atau mengarahkan kami ke "
     "PIC yang tepat? Proposal lengkap dapat diakses di: {{link_proposal}}\n\n"
     "Terima kasih banyak atas waktu dan perhatian {{sapaan_singkat}}.\n\n" + TTD_EMAIL),
    ("wa_umum", "WA", "umum", "", P_WA_PEMBUKA + P_WA_INTI),
    ("wa_mitra_lama", "WA", "mitra_lama", "", P_WA_PEMBUKA + P_MITRA + "\n\n" + P_WA_INTI),
    ("wa_alumni", "WA", "alumni", "",
     "Selamat {{waktu}}, {{sapaan}}. Mohon maaf mengganggu waktunya.\n\n"
     "Perkenalkan, saya {{nama_pengirim}}, mahasiswa Teknik Elektro ITB dari Divisi Ekstrakampus HME ITB. Izin "
     "menghubungi {{sapaan_singkat}} terkait {{perusahaan}}.\n\n"
     "HME ITB BP \"BERKARYA\" 2026/2027 sedang membuka kerja sama sponsorship untuk program kerja kami. Kami berharap "
     "{{perusahaan}} dapat menjadi bagian dari perjalanan HME tahun ini — melalui kerja sama ini, {{perusahaan}} "
     "mendapatkan eksposur ke 500+ mahasiswa aktif dan jejaring 2.000+ alumni, sekaligus akses awal ke talenta untuk "
     "magang maupun rekrutmen.\n\n"
     "Apakah {{sapaan_singkat}} berkenan membantu menyampaikan proposal kami ke pihak terkait, atau mengarahkan kami ke "
     "PIC yang tepat? Proposal: {{link_proposal}}\n\n"
     "Terima kasih banyak \U0001F64F\n{{nama_pengirim}} – HME ITB"),
    ("telepon_umum", "Telepon", "umum", "",
     "[Bahan telepon — bukan untuk dikirim]\n"
     "1. Selamat {{waktu}}, saya {{nama_pengirim}} dari Divisi Ekstrakampus HME ITB (Himpunan Mahasiswa Elektroteknik ITB).\n"
     "2. Izin bertanya, apakah saya bisa terhubung dengan bagian yang menangani sponsorship atau CSR di {{perusahaan}}?\n"
     "3. Kami sedang membuka kerja sama sponsorship untuk program kerja HME ITB BP \"BERKARYA\" 2026/2027, dengan "
     "jangkauan 500+ mahasiswa dan 2.000+ alumni Teknik Elektro ITB.\n"
     "4. Jika berkenan, boleh kami minta alamat email atau nomor WhatsApp PIC terkait agar kami dapat mengirimkan proposal?\n"
     "Setelah menelepon: catat nama/jabatan/kontak baru di kolom Update, lalu centang \"Sudah dihubungi?\"."),
]

CONFIG = [
    ("PAUSE", "FALSE", "Kill switch — TRUE = semua workflow berhenti."),
    ("TEST_MODE", "TRUE", "TRUE = email ke TEST_EMAIL ([TEST]), link WA ke TEST_WA, digest & notifikasi ke TEST_EMAIL."),
    ("TEST_EMAIL", "", "Email penerima uji (Kadiv)."),
    ("TEST_WA", "", "Nomor WA uji, mis. 0812xxxxxxx."),
    ("TEST_KUOTA_HARIAN", "3", "Maks email uji per hari selama TEST_MODE."),
    ("TEST_MAKS_DIGEST", "3", "Maks digest anggota yang dikirim ke TEST_EMAIL selama TEST_MODE (ringkasan Kadiv selalu dikirim)."),
    ("LINK_PROPOSAL", "", "WAJIB. Link Google Drive proposal (akses: Siapa saja yang memiliki link – Viewer). Draft tidak dibuat selama kosong."),
    ("INSTAGRAM_HME", "", "Untuk tanda tangan email, mis. @hmeitb."),
    ("WEBSITE_HME", "", "Untuk tanda tangan email."),
    ("LINK_SHEET", "", "Opsional. Kosong = link spreadsheet ini (dipakai di digest)."),
    ("EMAIL_KADIV", "", "Penerima ringkasan Kadiv, laporan mingguan, dan notifikasi error."),
    ("TANGGAL_MULAI_EMAIL", "", "Diisi otomatis oleh WF2 saat email asli pertama terkirim (dasar jadwal pemanasan)."),
    ("KUOTA_EMAIL", "1:10,2:20,3:30,4:40", "Minggu ke-n sejak TANGGAL_MULAI_EMAIL : maks email/hari."),
    ("JAM_KIRIM", "09:00-15:00", "Jam kirim email, Senin–Jumat (WF2 aktif 06:00–18:00)."),
    ("JEDA_EMAIL_MENIT", "3-8", "Jeda acak antar email (menit)."),
    ("MAKS_GAGAL_PER_HARI", "2", "Baris yang gagal dikirim sebanyak ini dalam sehari dilewati sampai besok."),
    ("WA_PER_ORANG_PER_HARI", "5", "Jumlah pesan WA pertama per PIC per hari di digest."),
    ("TELEPON_PER_ORANG_PER_HARI", "3", "Jumlah tugas telepon per PIC per hari di digest."),
    ("FU_MENUMPUK", "5", "Follow up jatuh tempo per orang di atas angka ini ditandai di ringkasan Kadiv."),
    ("KANAL_PRIORITAS", "WA", "WA atau Email — untuk baris yang punya nomor HP dan email."),
    ("BASE_URL_PELACAK", "", "Kosong = link wa.me langsung (magang centang manual). Isi URL publik n8n (mis. https://n8n.domain.com) untuk mengaktifkan pelacak klik WF3."),
    ("WAJIB_PERSETUJUAN", "FALSE", "TRUE = WF2 hanya mengirim baris yang kolom Disetujui dicentang."),
    ("PAKSA_BUAT_ULANG_DRAFT", "FALSE", "TRUE = WF1 membuat ulang semua draft yang belum terkirim pada run berikutnya, lalu otomatis kembali FALSE."),
    ("AI_PERSONALISASI", "FALSE", "TRUE = WF1 menambah 1–2 kalimat personal via OpenRouter (kredensial 'OpenRouter HME')."),
    ("AI_MODEL", "anthropic/claude-haiku-5.5", "Nama model OpenRouter (cek di openrouter.ai/models)."),
]

ANGGOTA_HEADER = ["Nama", "Nama Lengkap", "Peran", "Tim", "Jabatan", "Email", "Telegram Chat ID", "Aktif"]
LOG_HEADER = ["Timestamp", "Workflow", "ID", "Company", "Event", "Detail"]
JABATAN_DEFAULT = {"Kadiv": "Kepala Divisi Ekstrakampus", "Staf": "Staf Divisi Ekstrakampus", "Magang": "Divisi Ekstrakampus"}

KETERANGAN_BARU = [
    ("Kolom otomasi (n8n)", None),
    ("ID", "ID tetap baris (HME-0001 …). Jangan diubah/dihapus; baris baru diberi ID otomatis oleh WF1."),
    ("Nama Kontak / Nomor WA / Email Tujuan", "Hasil baca otomatis dari kolom Kontak & Email. Boleh dikoreksi. Isi '-' di Nama Kontak untuk sapaan umum."),
    ("Kanal", "WA / Email / Telepon / Tidak ada kontak. Kosongkan agar dihitung ulang oleh WF1."),
    ("Draft Subjek / Draft Pesan", "Disiapkan WF1 tiap pagi. Boleh diedit; kosongkan Draft Pesan untuk membuat ulang. {{waktu}} diganti pagi/siang/sore otomatis."),
    ("Link WA", "Klik untuk membuka WhatsApp dengan pesan terisi. Setelah terkirim, centang \"Sudah dihubungi?\" (kecuali pelacak aktif)."),
    ("Status Otomasi", "Belum disiapkan → Draft siap → (Mengirim) → Terkirim. Bounce / Dilewati / Manual (P1). Diisi n8n."),
    ("Gmail Thread ID / Ada Balasan / Tgl Balasan", "Diisi n8n saat email pertama terkirim dan saat sponsor membalas."),
    ("Jangan Otomatis", "Centang agar n8n melewati baris ini sepenuhnya."),
    ("Disetujui", "Hanya dipakai bila Config WAJIB_PERSETUJUAN = TRUE: ketua tim mencentang sebelum email dikirim."),
]

# ----------------------------------------------------------------- parsing (sama dengan lib.js)
RE_NUM = r"[+(]{0,2}[0-9][0-9\s\-.()]*[0-9]"
BAD_NAME = re.compile(
    r"\b(whatsapp|wa|cs|hunting|hotline|call ?cent(er|re)|customer|service|kantor|office|fax|ext|form|hubungi|marketing"
    r"|admin|humas|cabang|atau|data lama|nomor|telp|telepon|pusat|bagian|divisi|dept|departemen|info|sales|support|plasa"
    r"|plaza|sekretariat)\b|\.(com|co|id|org|net)\b|https?:|www\.", re.I)
RE_ANGKATAN = re.compile(r"\b(EL|EP|ET|EB|EI|II|IF|TF|FI|MS|TI|STI|STEI)\s*['’`]?\s*[0-9]{2}(\s*-?\s*an)?\b", re.I)
RE_HONOR = re.compile(r"^(pak|bapak|bpk|bu|ibu|kak|kakak|mba|mbak|mas)\b", re.I)


def s(v) -> str:
    if v is None:
        return ""
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    return str(v).strip()


def as_bool(v) -> bool:
    if v is True:
        return True
    if v in (False, None):
        return False
    if isinstance(v, (int, float)):
        return v != 0
    return str(v).strip().lower() in ("true", "ya", "yes", "y", "1", "v", "x", "✓", "✔", "benar")


def classify_number(raw: str):
    d = re.sub(r"[^0-9]", "", raw)
    if len(d) < 5:
        return None
    if d.startswith("62") and len(d) >= 10:
        rest = d[2:]
    elif d.startswith("0"):
        rest = d[1:]
    else:
        rest = d
    if rest.startswith("0"):
        rest = rest[1:]
    if re.match(r"8[1-9]", rest) and 9 <= len(rest) <= 12:  # 0800 = bebas pulsa
        return ("mobile", "62" + rest)
    if d.startswith("0") and len(d) < 9:
        return None
    if not d.startswith("0") and not d.startswith("62") and len(d) == 6:
        return None
    if len(d) > 15:
        return None
    return ("office", d)


def split_merged(raw: str):
    toks = [(m.group(0), m.start(), m.end()) for m in re.finditer(r"\S+", raw)]
    groups, cur = [], None
    for t, a, b in toks:
        if cur:
            digits = len(re.sub(r"[^0-9]", "", raw[cur[0]:cur[1]]))
            if (digits >= 9 and re.match(r"[+(]*(0|62|\+)", t)) or (digits >= 5 and re.match(r"[+(]*(08|628)", t)):
                groups.append(cur)
                cur = [a, b]
                continue
            cur[1] = b
        else:
            cur = [a, b]
    if cur:
        groups.append(cur)
    return [(raw[a:b], b) for a, b in groups]


def split_glued(d: str):
    acc = []

    def dfs(i):
        if i == len(d):
            return True
        if not (d[i] == "0" or d.startswith("62", i)):
            return False
        for ln in range(13, 8, -1):
            nxt = i + ln
            if nxt > len(d):
                continue
            if nxt < len(d) and not (d[nxt] == "0" or d.startswith("62", nxt)):
                continue
            p = d[i:nxt]
            if not classify_number(p):
                continue
            acc.append(p)
            if dfs(nxt):
                return True
            acc.pop()
        return False

    return acc if dfs(0) else []


def balanced_paren(text: str, start: int) -> str:
    depth = 0
    for i in range(start, len(text)):
        if text[i] == "(":
            depth += 1
        elif text[i] == ")":
            depth -= 1
            if depth == 0:
                return text[start + 1:i]
    return text[start + 1:]


def clean_name(raw: str) -> str:
    t = s(raw)
    t = re.split(r"\s[–—-]\s|;|,|\s/\s", t)[0]
    t = re.sub(r"\([^()]*\)", " ", t)
    t = re.sub(r"[()]", " ", t)
    t = RE_ANGKATAN.sub(" ", t)
    t = re.sub(r"\b(alumni|nomor|hp|whatsapp)\b.*$", "", t, flags=re.I)
    t = re.sub(r"\s+atau\s*$", "", t, flags=re.I)
    t = re.sub(r"^\s*atau\s+", "", t, flags=re.I)
    t = re.sub(r"[^A-Za-zÀ-ɏ'’.\s\-]", " ", t)
    t = re.sub(r"\s+", " ", t).strip()
    t = re.sub(r"^[\s.\-'’]+|[\s\-'’]+$", "", t)
    if not re.search(r"[A-Za-z]{2,}", t) or not re.search(r"[A-Z]", t):
        return ""
    if BAD_NAME.search(t):
        return ""
    if len(t.split(" ")) > 6:
        return ""
    return t


SKIP_RE = re.compile(r"^(?:[\s,)]|ext\.?\s*[0-9]+|" + RE_NUM + r")*", re.I)


def name_after(line: str, idx: int) -> str:
    rest = SKIP_RE.sub("", line[idx:], count=1)
    if not rest.startswith("("):
        return ""
    return clean_name(balanced_paren(rest, 0))


def parse_kontak(text):
    res = {"mobiles": [], "offices": [], "nama": ""}
    for line in re.split(r"\r?\n", s(text)):
        if re.search(r"kontak lain\s*:?\s*$", line.strip(), re.I):
            continue
        for m in re.finditer(RE_NUM, line):
            for gtext, gend in split_merged(m.group(0)):
                digits = re.sub(r"[^0-9]", "", gtext)
                parts = split_glued(digits) if len(digits) > 13 else [gtext]
                for part in parts:
                    c = classify_number(part)
                    if not c:
                        continue
                    if c[0] == "mobile":
                        if c[1] not in res["mobiles"]:
                            res["mobiles"].append(c[1])
                            if len(res["mobiles"]) == 1:
                                res["nama"] = name_after(line, m.start() + gend)
                    elif c[1] not in res["offices"]:
                        res["offices"].append(c[1])
    return res


def parse_emails(text):
    out = []
    for m in re.finditer(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}", s(text)):
        e = re.sub(r"\.+$", "", m.group(0).lower())
        if e not in out:
            out.append(e)
    return out


def decide_kanal(nomor, email, offices, prioritas="WA"):
    if nomor and email:
        return "Email" if prioritas.lower() == "email" else "WA"
    if nomor:
        return "WA"
    if email:
        return "Email"
    if offices:
        return "Telepon"
    return "Tidak ada kontak"


def decide_segmen(row):
    if re.match(r"ya", s(row.get("Alumni HME")), re.I):
        return "alumni"
    if s(row.get("Riwayat Sponsor HME")):
        return "mitra_lama"
    return "umum"


def initial_status(row):
    if as_bool(row.get("Jangan Otomatis")) or s(row.get("Prioritas")).lower() == "tidak aktif":
        return "Dilewati"
    if s(row.get("Prioritas")) == "1":
        return "Manual (P1)"
    return "Belum disiapkan"


def derive(row, kanal_prioritas="WA"):
    k = parse_kontak(row.get(KOLOM_KONTAK))
    em = parse_emails(row.get("Email"))
    nomor = k["mobiles"][0] if k["mobiles"] else ""
    email = em[0] if em else ""
    return {
        "Nama Kontak": k["nama"], "Nomor WA": nomor, "Email Tujuan": email,
        "Kanal": decide_kanal(nomor, email, k["offices"], kanal_prioritas),
        "Segmen Template": decide_segmen(row), "Status Otomasi": initial_status(row),
        "_mobiles": len(k["mobiles"]), "_offices": len(k["offices"]),
    }


# ----------------------------------------------------------------- workbook
def style_header(cell, ref):
    cell.font = copy.copy(ref.font)
    cell.fill = copy.copy(ref.fill)
    cell.alignment = copy.copy(ref.alignment)
    cell.border = copy.copy(ref.border)


def add_sheet(wb, title, header, rows, widths, ref_header):
    if title in wb.sheetnames:
        del wb[title]
    ws = wb.create_sheet(title)
    ws.append(header)
    for c in range(1, len(header) + 1):
        style_header(ws.cell(1, c), ref_header)
        ws.column_dimensions[get_column_letter(c)].width = widths[c - 1] if c - 1 < len(widths) else 18
    for r in rows:
        ws.append(list(r))
    ws.freeze_panes = "A2"
    return ws


def anggota_rows(wb):
    rows = [("Alfin", "", "Kadiv", "-", JABATAN_DEFAULT["Kadiv"], "", "", True)]
    pp = wb["Pembagian PIC"]
    for r in range(5, pp.max_row + 1):
        nama, peran, tim = pp.cell(r, 1).value, pp.cell(r, 2).value, pp.cell(r, 3).value
        if not nama or s(nama).lower() == "total":
            if s(nama).lower() == "total":
                break
            continue
        rows.append((s(nama), "", s(peran), s(tim), JABATAN_DEFAULT.get(s(peran), "Divisi Ekstrakampus"), "", "", True))
    return rows


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--input", type=Path, default=DEFAULT_IN)
    ap.add_argument("--output", type=Path, default=DEFAULT_OUT)
    ap.add_argument("--kanal-prioritas", default="WA", choices=["WA", "Email"])
    ap.add_argument("--dump-json", type=Path, help="tulis baris + kolom turunan ke JSON (untuk uji silang dengan lib.js)")
    args = ap.parse_args(argv)

    if not args.input.exists():
        alt = ROOT / "data" / "Kontak_Sponsorship_HME_2026_Pembagian.xlsx"
        if alt.exists():
            args.input = alt
        else:
            sys.exit(f"File input tidak ditemukan: {args.input}")

    wb = openpyxl.load_workbook(args.input)
    src_name = "Database" if "Database" in wb.sheetnames else "Sheet1"
    ws = wb[src_name]
    ws.title = "Database"

    # rumus yang merujuk Sheet1 -> Database
    fixed = 0
    for sh in wb.worksheets:
        for row in sh.iter_rows():
            for c in row:
                if isinstance(c.value, str) and c.value.startswith("=") and "Sheet1!" in c.value:
                    c.value = c.value.replace("Sheet1!", "Database!")
                    fixed += 1
    for name in list(wb.defined_names.keys()) if hasattr(wb.defined_names, "keys") else []:
        dn = wb.defined_names[name]
        if dn.attr_text and "Sheet1!" in dn.attr_text:
            dn.attr_text = dn.attr_text.replace("Sheet1!", "Database!")
    for sh in wb.worksheets:
        for name in list(getattr(sh, "defined_names", {}).keys()):
            dn = sh.defined_names[name]
            if dn.attr_text and "Sheet1!" in dn.attr_text:
                dn.attr_text = dn.attr_text.replace("Sheet1!", "Database!")

    header = [c.value for c in ws[1]]
    while header and header[-1] is None:
        header.pop()
    if "ID" in header:
        sys.exit("Sheet Database sudah punya kolom ID — sepertinya sudah dimigrasi.")
    idx = {h: i for i, h in enumerate(header)}
    ref_header = ws.cell(1, len(header))
    first_new = len(header) + 1
    for j, (name, width) in enumerate(KOLOM_BARU):
        col = first_new + j
        cell = ws.cell(1, col, name)
        style_header(cell, ref_header)
        ws.column_dimensions[get_column_letter(col)].width = width
    col_of = {name: first_new + j for j, (name, _) in enumerate(KOLOM_BARU)}

    last_row = ws.max_row
    while last_row > 1 and not ws.cell(last_row, idx["Company"] + 1).value:
        last_row -= 1

    summary = collections.Counter()
    status_c, segmen_c = collections.Counter(), collections.Counter()
    kanal_pic = collections.Counter()
    gagal = []
    dump = []
    n = 0
    for r in range(2, last_row + 1):
        row = {h: ws.cell(r, i + 1).value for h, i in idx.items()}
        if not s(row.get("Company")):
            continue
        n += 1
        d = derive(row, args.kanal_prioritas)
        rid = f"HME-{n:04d}"
        values = {"ID": rid, **{k: v for k, v in d.items() if not k.startswith("_")},
                  "Ada Balasan": False, "Jangan Otomatis": False, "Disetujui": False}
        for k, v in values.items():
            ws.cell(r, col_of[k], v)
        ws.cell(r, col_of["Nomor WA"]).number_format = "@"
        ws.cell(r, col_of["Tgl Balasan"]).number_format = "DD/MM/YYYY"
        for k in ("Draft Pesan", "Link WA"):
            ws.cell(r, col_of[k]).alignment = Alignment(wrap_text=False, vertical="top")
        summary[d["Kanal"]] += 1
        status_c[d["Status Otomasi"]] += 1
        segmen_c[d["Segmen Template"]] += 1
        if s(row.get("PIC")):
            kanal_pic[d["Kanal"]] += 1
        kontak = s(row.get(KOLOM_KONTAK))
        if kontak and re.search(r"[0-9]{5,}", re.sub(r"[\s\-.()+]", "", kontak)) and d["_mobiles"] == 0 and d["_offices"] == 0:
            gagal.append((rid, s(row.get("Company")), kontak[:80]))
        if args.dump_json:
            dump.append({"ID": rid, **{k: s(v) for k, v in row.items() if k in (
                "No", "Company", "Prioritas", "PIC", "Gelombang", "Alumni HME", "Riwayat Sponsor HME", KOLOM_KONTAK, "Email")},
                **{k: v for k, v in d.items() if not k.startswith("_")}})

    last_col = get_column_letter(first_new + len(KOLOM_BARU) - 1)
    rng = lambda name: f"{get_column_letter(col_of[name])}2:{get_column_letter(col_of[name])}{last_row}"
    for name, items in (("Kanal", KANAL_LIST), ("Segmen Template", SEGMEN_LIST), ("Status Otomasi", STATUS_LIST)):
        dv = DataValidation(type="list", formula1='"' + ",".join(items) + '"', allow_blank=True, showErrorMessage=False)
        dv.add(rng(name))
        ws.add_data_validation(dv)
    dv = DataValidation(type="list", formula1='"TRUE,FALSE"', allow_blank=True)
    for name in ("Ada Balasan", "Jangan Otomatis", "Disetujui"):
        dv.add(rng(name))
    ws.add_data_validation(dv)
    ws.auto_filter.ref = f"A1:{last_col}{last_row}"

    add_sheet(wb, "Anggota", ANGGOTA_HEADER, anggota_rows(wb), [14, 28, 10, 38, 28, 30, 18, 8], ref_header)
    add_sheet(wb, "Template", ["Kode", "Kanal", "Segmen", "Subjek", "Isi"], TEMPLATES, [16, 9, 12, 48, 100], ref_header)
    wt = wb["Template"]
    for r in range(2, wt.max_row + 1):
        wt.cell(r, 5).alignment = Alignment(wrap_text=True, vertical="top")
    add_sheet(wb, "Config", ["Key", "Value", "Keterangan"], CONFIG, [26, 34, 100], ref_header)
    add_sheet(wb, "Log", LOG_HEADER, [], [20, 8, 11, 32, 22, 100], ref_header)

    ket = wb["Keterangan"]
    start = ket.max_row + 2
    for i, (a, b) in enumerate(KETERANGAN_BARU):
        ket.cell(start + i, 1, a)
        if b:
            ket.cell(start + i, 2, b)
        else:
            ket.cell(start + i, 1).font = Font(bold=True)

    args.output.parent.mkdir(parents=True, exist_ok=True)
    wb.save(args.output)
    if args.dump_json:
        args.dump_json.write_text(json.dumps(dump, ensure_ascii=False, indent=0), encoding="utf-8")

    print(f"Disimpan: {args.output}")
    print(f"Baris perusahaan: {n} | rumus diperbarui (Sheet1 -> Database): {fixed}")
    print("Kanal (semua baris):", dict(summary.most_common()))
    print("Kanal (baris ber-PIC):", dict(kanal_pic.most_common()))
    print("Status Otomasi awal:", dict(status_c.most_common()))
    print("Segmen Template:", dict(segmen_c.most_common()))
    print(f"Nomor yang gagal diparse (ada angka tapi tidak dikenali): {len(gagal)}")
    for g in gagal[:20]:
        print("   ", *g)
    return 0


if __name__ == "__main__":
    sys.exit(main())
