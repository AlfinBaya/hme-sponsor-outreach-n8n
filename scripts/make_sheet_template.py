#!/usr/bin/env python3
"""Buat template Google Sheet kosong (struktur siap pakai, tanpa data kontak asli).

Isi: sheet Database (header lengkap + 1 baris contoh fiktif), Anggota (contoh), Template (pesan §8),
Config (nilai default), Log (header). Unggah ke Google Drive lalu "Buka dengan Google Spreadsheet".

  docker run --rm -v "${PWD}:/w" -w /w python:3.12-slim sh -c "pip install -q openpyxl && python -I scripts/make_sheet_template.py --output data/Template_Sheet_Sponsorship.xlsx"
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

import openpyxl
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

sys.path.insert(0, str(Path(__file__).resolve().parent))
import prepare_sheet as ps  # noqa: E402

KOLOM_ASLI = [
    ("No", 6), ("Company", 30), ("Prioritas", 9), ("Tim", 26), ("PIC", 14), ("Gelombang", 10),
    ("Sudah dihubungi?", 12), ("Tgl Dihubungi", 12), ("Follow Up 1", 10), ("Follow Up 2", 10),
    ("Tgl Follow Up Terakhir", 14), ("Follow Up Berikutnya", 14), ("Hasil", 14), ("Bentuk Sponsor", 14),
    ("Nilai (Rp)", 14), ("Update", 28), ("Kontak (Nomor – Nama/Jabatan)", 40), ("Email", 30), ("Alumni HME", 13),
    ("Riwayat Sponsor HME", 28), ("Catatan", 30), ("Sektor", 14), ("Sumber", 16),
]
TIM = ["Tim 1 – Energi & Tambang", "Tim 2 – Telko & Elektronik", "Tim 3 – Bank, Keuangan & BUMN",
       "Tim 4 – Manufaktur, Otomotif & Material", "Tim 5 – FnB & Consumer", "Tim 6 – Startup, Digital, Media & Lainnya"]
HEADER_FILL = PatternFill("solid", fgColor="93C47D")


def header(ws, cols):
    for i, (name, width) in enumerate(cols, start=1):
        c = ws.cell(1, i, name)
        c.font = Font(bold=True)
        c.fill = HEADER_FILL
        c.alignment = Alignment(vertical="center", wrap_text=True)
        ws.column_dimensions[get_column_letter(i)].width = width
    ws.freeze_panes = "A2"


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--output", type=Path, required=True)
    args = ap.parse_args(argv)

    wb = openpyxl.Workbook()
    db = wb.active
    db.title = "Database"
    cols = KOLOM_ASLI + ps.KOLOM_BARU
    header(db, cols)
    idx = {name: i for i, (name, _) in enumerate(cols, start=1)}
    contoh = {
        "No": "1.", "Company": "PT Contoh Sejahtera (hapus baris ini)", "Prioritas": "2", "Tim": TIM[0], "PIC": "contoh_magang",
        "Gelombang": "1", "Sudah dihubungi?": False, "Follow Up 1": False, "Follow Up 2": False,
        "Kontak (Nomor – Nama/Jabatan)": "0812-0000-0000 (Bapak Contoh – Manajer CSR)", "Email": "csr@contoh.co.id",
        "Sektor": "Energi", "Sumber": "Contoh", "Ada Balasan": False, "Jangan Otomatis": False, "Disetujui": False,
    }
    for k, v in contoh.items():
        db.cell(2, idx[k], v)
    L = lambda n: get_column_letter(idx[n])  # noqa: E731
    db.cell(2, idx["Follow Up Berikutnya"],
            f'=IF(OR({L("Sudah dihubungi?")}2<>TRUE,{L("Hasil")}2<>"",{L("Tgl Dihubungi")}2=""),"",'
            f'WORKDAY(MAX({L("Tgl Dihubungi")}2,{L("Tgl Follow Up Terakhir")}2),'
            f'IF({L("Follow Up 2")}2=TRUE,5,IF(LEFT({L("Alumni HME")}2,2)="Ya",3,5))))')
    for n in ("Tgl Dihubungi", "Tgl Follow Up Terakhir", "Follow Up Berikutnya", "Tgl Balasan"):
        db.cell(2, idx[n]).number_format = "DD/MM/YYYY"
    db.cell(2, idx["Nomor WA"]).number_format = "@"
    lists = {
        "Prioritas": "1,2,3,Tidak aktif", "Gelombang": "1,2,Cadangan,-",
        "Hasil": "Negosiasi,Deal,Ditolak,Tidak merespons,Kontak tidak valid",
        "Bentuk Sponsor": "Dana,In-kind,Dana + In-kind,Media partner,Lainnya",
        "Kanal": ",".join(ps.KANAL_LIST), "Segmen Template": ",".join(ps.SEGMEN_LIST),
        "Status Otomasi": ",".join(ps.STATUS_LIST),
    }
    for name, items in lists.items():
        dv = DataValidation(type="list", formula1=f'"{items}"', allow_blank=True, showErrorMessage=False)
        dv.add(f"{L(name)}2:{L(name)}1000")
        db.add_data_validation(dv)
    db.auto_filter.ref = f"A1:{get_column_letter(len(cols))}1"

    ang = wb.create_sheet("Anggota")
    header(ang, [(h, w) for h, w in zip(ps.ANGGOTA_HEADER, [14, 28, 10, 38, 28, 30, 18, 8])])
    for r in [("contoh_kadiv", "Nama Lengkap Kadiv", "Kadiv", "-", ps.JABATAN_DEFAULT["Kadiv"], "", "", True),
              ("contoh_staf", "Nama Lengkap Staf", "Staf", TIM[0], ps.JABATAN_DEFAULT["Staf"], "", "", True),
              ("contoh_magang", "Nama Lengkap Magang", "Magang", TIM[0], ps.JABATAN_DEFAULT["Magang"], "", "", True)]:
        ang.append(list(r))

    tpl = wb.create_sheet("Template")
    header(tpl, [("Kode", 16), ("Kanal", 9), ("Segmen", 12), ("Subjek", 48), ("Isi", 100)])
    for t in ps.TEMPLATES:
        tpl.append(list(t))
    for r in range(2, tpl.max_row + 1):
        tpl.cell(r, 5).alignment = Alignment(wrap_text=True, vertical="top")

    cfg = wb.create_sheet("Config")
    header(cfg, [("Key", 26), ("Value", 34), ("Keterangan", 100)])
    for k, v, d in ps.CONFIG:
        cfg.append([k, v, d])
    for r in range(2, cfg.max_row + 1):
        cfg.cell(r, 2).number_format = "@"

    log = wb.create_sheet("Log")
    header(log, [(h, w) for h, w in zip(ps.LOG_HEADER, [20, 8, 11, 32, 22, 100])])

    ket = wb.create_sheet("Keterangan")
    ket.column_dimensions["A"].width = 36
    ket.column_dimensions["B"].width = 110
    ket.append(["Cara memakai template", None])
    ket.cell(1, 1).font = Font(bold=True)
    for a, b in [
        ("1. Database", "Hapus baris contoh, tempel data perusahaan Anda mulai baris 2 (kolom A–W). Kolom X ke kanan diisi n8n (WF1)."),
        ("2. Checkbox", "Setelah dibuka di Google Sheets: pilih kolom Sudah dihubungi?, Follow Up 1, Follow Up 2, Ada Balasan, Jangan Otomatis, Disetujui, dan Anggota!Aktif → Insert → Checkbox."),
        ("3. Rumus", "Salin rumus Follow Up Berikutnya (kolom L) dari baris 2 ke semua baris data."),
        ("4. Zona waktu", "File → Settings → Time zone: (GMT+07:00) Jakarta."),
        ("5. PIC", "Isi sheet Anggota; kolom Nama harus sama persis dengan isi kolom PIC di Database."),
        ("6. Config", "Wajib diisi: LINK_PROPOSAL, TEST_EMAIL, TEST_WA, EMAIL_KADIV. Biarkan TEST_MODE = TRUE sampai uji selesai."),
    ] + ps.KETERANGAN_BARU[1:]:
        ket.append([a, b])

    args.output.parent.mkdir(parents=True, exist_ok=True)
    wb.save(args.output)
    print(f"Template disimpan: {args.output}")


if __name__ == "__main__":
    sys.exit(main())
