"""Ekspor sheet Database dari Excel asli ke JSON berbentuk keluaran node Google Sheets (untuk tests/harness.js).

docker run --rm -v "${PWD}:/w" -w /w python:3.12-slim sh -c "pip install -q openpyxl && python -I tests/export_rows.py"
"""
import json
import sys
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parent.parent
src = ROOT / "data" / "Sistem_Kontak_Sponsorship_HME_2026.xlsx"
wb = openpyxl.load_workbook(src)
ws = wb["Sheet1"] if "Sheet1" in wb.sheetnames else wb["Database"]
hdr = [c.value for c in ws[1]]
rows = []
for r in range(2, ws.max_row + 1):
    row = {"row_number": r}
    for i, h in enumerate(hdr):
        if h is None:
            continue
        v = ws.cell(r, i + 1).value
        if isinstance(v, str) and v.startswith("="):
            v = ""  # rumus: nilai terhitung kosong karena belum ada yang dihubungi
        row[h] = "" if v is None else v
    if row.get("Company"):
        rows.append(row)
pp = wb["Pembagian PIC"]
anggota = [{"Nama": "Alfin", "Nama Lengkap": "Alfin (Kadiv)", "Peran": "Kadiv", "Tim": "-", "Jabatan": "Kepala Divisi Ekstrakampus", "Email": "kadiv@example.com", "Aktif": True}]
for r in range(5, 27):
    nama = pp.cell(r, 1).value
    if nama:
        anggota.append({"Nama": nama, "Nama Lengkap": f"{nama} Lengkap", "Peran": pp.cell(r, 2).value, "Tim": pp.cell(r, 3).value,
                        "Jabatan": "", "Email": f"{str(nama).replace(' ', '')}@example.com", "Aktif": True})
sys.path.insert(0, str(ROOT / "scripts"))
import prepare_sheet as ps  # noqa: E402

templates = [dict(zip(["Kode", "Kanal", "Segmen", "Subjek", "Isi"], t)) for t in ps.TEMPLATES]
uji = {"LINK_PROPOSAL": "https://drive.google.com/file/d/CONTOH/view", "TEST_EMAIL": "uji@example.com",
       "TEST_WA": "0812-3456-7890", "EMAIL_KADIV": "kadiv@example.com", "INSTAGRAM_HME": "@hmeitb"}
config = [{"Key": k, "Value": uji.get(k, v), "Keterangan": d} for k, v, d in ps.CONFIG]
out = ROOT / "data" / "fixture.json"
out.write_text(json.dumps({"rows": rows, "anggota": anggota, "templates": templates, "config": config},
                          ensure_ascii=False, default=str), encoding="utf-8")
print(f"{len(rows)} baris, {len(anggota)} anggota -> {out}", file=sys.stderr)
