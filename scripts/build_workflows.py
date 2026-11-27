#!/usr/bin/env python3
"""Bangun file JSON workflow n8n (workflows/*.json) dari kode di workflows/src/.

Setiap node Code mendapat salinan workflows/src/lib.js di bagian atas, jadi logika bersama
cukup diedit di satu tempat. Jalankan ulang skrip ini setiap kali mengubah file di src/.

  docker run --rm -v "${PWD}:/w" -w /w python:3.12-slim python -I scripts/build_workflows.py

ID spreadsheet dibaca dari HME_SHEET_ID di .env (atau variabel lingkungan), atau --sheet-id.
Folder keluaran bisa diganti dengan --out (default: workflows/).
Kredensial dirujuk berdasarkan nama: "Google HME", "Gmail HME", "OpenRouter HME".
"""
from __future__ import annotations

import argparse
import json
import os
import re
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "workflows" / "src"
OUT = ROOT / "workflows"


def env_value(key: str, default: str = "") -> str:
    if os.environ.get(key):
        return os.environ[key]
    f = ROOT / ".env"
    if f.exists():
        for line in f.read_text(encoding="utf-8").splitlines():
            m = re.match(rf"^\s*{key}\s*=\s*(.*)$", line)
            if m and m.group(1).strip():
                return m.group(1).strip().strip("'\"")
    return default


SHEET_ID = env_value("HME_SHEET_ID", "GANTI_DENGAN_ID_SPREADSHEET")
CRED_SHEETS = {"googleSheetsOAuth2Api": {"id": "hmeCredSheets001", "name": "Google HME"}}
CRED_GMAIL = {"gmailOAuth2": {"id": "hmeCredGmail0001", "name": "Gmail HME"}}
CRED_OPENROUTER = {"httpHeaderAuth": {"id": "hmeCredOpenR0001", "name": "OpenRouter HME"}}
ERROR_WF_ID = "HmeWfErrHandler0"
LIB = (SRC / "lib.js").read_text(encoding="utf-8")

DB_COLS = [
    "No", "Company", "Prioritas", "Tim", "PIC", "Gelombang", "Sudah dihubungi?", "Tgl Dihubungi", "Follow Up 1",
    "Follow Up 2", "Tgl Follow Up Terakhir", "Follow Up Berikutnya", "Hasil", "Bentuk Sponsor", "Nilai (Rp)", "Update",
    "Kontak (Nomor – Nama/Jabatan)", "Email", "Alumni HME", "Riwayat Sponsor HME", "Catatan", "Sektor", "Sumber",
    "ID", "Nama Kontak", "Nomor WA", "Email Tujuan", "Kanal", "Segmen Template", "Draft Subjek", "Draft Pesan",
    "Link WA", "Status Otomasi", "Gmail Thread ID", "Ada Balasan", "Tgl Balasan", "Jangan Otomatis", "Disetujui",
]
LOG_COLS = ["Timestamp", "Workflow", "ID", "Company", "Event", "Detail"]
CONFIG_COLS = ["Key", "Value", "Keterangan"]
def make_doc(sheet_id: str) -> dict:
    return {"__rl": True, "value": sheet_id, "mode": "id", "cachedResultName": "Sponsorship HME",
            "cachedResultUrl": f"https://docs.google.com/spreadsheets/d/{sheet_id}/edit"}


DOC = make_doc(SHEET_ID)


class WF:
    def __init__(self, wid: str, name: str, file: str, error_wf: bool = True):
        self.id, self.name, self.file, self.error_wf = wid, name, file, error_wf
        self.nodes: list[dict] = []
        self.conns: dict = {}

    def add(self, name, type_, ver, params, pos, **extra):
        node = {"parameters": params, "id": str(uuid.uuid5(uuid.NAMESPACE_URL, f"hme/{self.id}/{name}")),
                "name": name, "type": type_, "typeVersion": ver, "position": list(pos)}
        node.update({k: v for k, v in extra.items() if v is not None})
        self.nodes.append(node)
        return name

    def link(self, a, b, out=0, inp=0):
        main = self.conns.setdefault(a, {"main": []})["main"]
        while len(main) <= out:
            main.append([])
        main[out].append({"node": b, "type": "main", "index": inp})

    def chain(self, *names):
        for a, b in zip(names, names[1:]):
            self.link(a, b)

    def note(self, text, pos, w=420, h=200):
        n = len([x for x in self.nodes if x["type"] == "n8n-nodes-base.stickyNote"]) + 1
        self.add(f"Catatan {n}", "n8n-nodes-base.stickyNote", 1, {"content": text, "width": w, "height": h}, pos)

    def to_json(self):
        settings = {"executionOrder": "v1", "timezone": "Asia/Jakarta", "saveManualExecutions": True,
                    "callerPolicy": "workflowsFromSameOwner"}
        if self.error_wf:
            settings["errorWorkflow"] = ERROR_WF_ID
        return {"id": self.id, "name": self.name, "nodes": self.nodes, "connections": self.conns,
                "settings": settings, "active": False, "pinData": {}, "tags": [],
                "meta": {"templateCredsSetupCompleted": True}}


# ---------------------------------------------------------------- helper node
def js(files, lib=True, replace=None):
    code = "".join((SRC / f).read_text(encoding="utf-8") for f in files)
    for k, v in (replace or {}).items():
        code = code.replace(k, v)
    if lib:
        code = LIB + f"\nconst SHEET_URL = 'https://docs.google.com/spreadsheets/d/{SHEET_ID}/edit';\n\n" + code
    return code


def code(wf, name, files, pos, lib=True, replace=None, **extra):
    return wf.add(name, "n8n-nodes-base.code", 2, {"jsCode": js(files, lib, replace)}, pos, **extra)


def schema(cols, extra=None):
    out = [{"id": c, "displayName": c, "required": False, "defaultMatch": False, "display": True, "type": "string",
            "canBeUsedToMatch": True, "removed": False} for c in cols]
    if extra:
        out.append({"id": extra, "displayName": extra, "required": False, "defaultMatch": False, "display": True,
                    "type": "number", "canBeUsedToMatch": True, "readOnly": True, "removed": False})
    return out


def sheet_rl(name):
    return {"__rl": True, "value": name, "mode": "name"}


def sheets_read(wf, name, sheet, pos, filters=None, once=True):
    p = {"authentication": "oAuth2", "resource": "sheet", "operation": "read", "documentId": DOC,
         "sheetName": sheet_rl(sheet),
         "options": {"outputFormatting": {"values": {"general": "UNFORMATTED_VALUE", "date": "SERIAL_NUMBER"}}}}
    if filters:
        p["filtersUI"] = {"values": [{"lookupColumn": c, "lookupValue": v} for c, v in filters]}
    return wf.add(name, "n8n-nodes-base.googleSheets", 4.7, p, pos, credentials=CRED_SHEETS,
                  executeOnce=True if once else None, alwaysOutputData=True)


def sheets_update(wf, name, sheet, match, pos, cols=None, **extra):
    cols = cols or DB_COLS
    p = {"authentication": "oAuth2", "resource": "sheet", "operation": "update", "documentId": DOC,
         "sheetName": sheet_rl(sheet),
         "columns": {"mappingMode": "autoMapInputData", "value": {}, "matchingColumns": [match],
                     "schema": schema(cols, "row_number" if match == "row_number" else None)},
         "options": {"cellFormat": "USER_ENTERED", "handlingExtraData": "ignoreIt"}}
    return wf.add(name, "n8n-nodes-base.googleSheets", 4.7, p, pos, credentials=CRED_SHEETS, **extra)


def log_append(wf, name, pos, **extra):
    p = {"authentication": "oAuth2", "resource": "sheet", "operation": "append", "documentId": DOC,
         "sheetName": sheet_rl("Log"),
         "columns": {"mappingMode": "autoMapInputData", "value": {}, "matchingColumns": [], "schema": schema(LOG_COLS)},
         "options": {"cellFormat": "RAW", "handlingExtraData": "ignoreIt", "useAppend": True}}
    return wf.add(name, "n8n-nodes-base.googleSheets", 4.7, p, pos, credentials=CRED_SHEETS, **extra)


def gmail_send(wf, name, pos, to="={{ $json.to }}", subject="={{ $json.subject }}", message="={{ $json.html }}",
               html=True, sender="Sistem Sponsorship HME ITB", **extra):
    p = {"resource": "message", "operation": "send", "sendTo": to, "subject": subject,
         "emailType": "html" if html else "text", "message": message,
         "options": {"appendAttribution": False, "senderName": sender}}
    return wf.add(name, "n8n-nodes-base.gmail", 2.2, p, pos, credentials=CRED_GMAIL, **extra)


def gmail_labels(wf, name, pos):
    return wf.add(name, "n8n-nodes-base.gmail", 2.2, {"resource": "label", "operation": "getAll", "returnAll": True},
                  pos, credentials=CRED_GMAIL, executeOnce=True, alwaysOutputData=True)


def gmail_add_label(wf, name, pos):
    p = {"resource": "thread", "operation": "addLabels", "threadId": "={{ $json.threadId }}",
         "labelIds": "={{ $json.labelIds }}"}
    return wf.add(name, "n8n-nodes-base.gmail", 2.2, p, pos, credentials=CRED_GMAIL, onError="continueRegularOutput")


VAULT = "/home/node/obsidian"  # vault Obsidian di-mount di docker-compose.yml


def file_read(wf, name, selector, pos):
    return wf.add(name, "n8n-nodes-base.readWriteFile", 1.1,
                  {"operation": "read", "fileSelector": selector, "options": {}}, pos,
                  executeOnce=True, alwaysOutputData=True, onError="continueRegularOutput")


def extract_text(wf, name, pos):
    return wf.add(name, "n8n-nodes-base.extractFromFile", 1.1,
                  {"operation": "text", "binaryPropertyName": "data", "destinationKey": "teks",
                   "options": {"keepSource": "both"}}, pos,
                  alwaysOutputData=True, onError="continueRegularOutput")


def to_text_file(wf, name, pos):
    return wf.add(name, "n8n-nodes-base.convertToFile", 1.1,
                  {"operation": "toText", "sourceProperty": "content", "binaryPropertyName": "data",
                   "options": {"fileName": "={{ $json.path.split('/').pop() }}", "encoding": "utf8", "addBOM": False}},
                  pos)


def file_write(wf, name, path_expr, pos):
    return wf.add(name, "n8n-nodes-base.readWriteFile", 1.1,
                  {"operation": "write", "fileName": path_expr, "dataPropertyName": "data", "options": {}}, pos)


def schedule(wf, name, cron, pos, coalesce=False):
    p = {"rule": {"interval": [{"field": "cronExpression", "expression": cron}]}}
    if coalesce:
        p["misfirePolicy"] = "coalesce"
    return wf.add(name, "n8n-nodes-base.scheduleTrigger", 1.4, p, pos)


def manual(wf, name, pos):
    return wf.add(name, "n8n-nodes-base.manualTrigger", 1, {}, pos)


def cond(left, op_type, operation, right=None):
    c = {"id": str(uuid.uuid5(uuid.NAMESPACE_URL, f"{left}{operation}{right}")), "leftValue": left,
         "operator": {"type": op_type, "operation": operation}}
    if op_type == "boolean":
        c["operator"]["singleValue"] = True
        c["rightValue"] = ""
    else:
        c["rightValue"] = right
    return {"options": {"caseSensitive": True, "leftValue": "", "typeValidation": "loose", "version": 2},
            "conditions": [c], "combinator": "and"}


def if_node(wf, name, left_expr, pos):
    return wf.add(name, "n8n-nodes-base.if", 2.2,
                  {"conditions": cond(left_expr, "boolean", "true"), "looseTypeValidation": True, "options": {}}, pos)


def switch_op(wf, name, ops, pos, field="_op"):
    rules = [{"conditions": cond(f"={{{{ $json.{field} }}}}", "string", "equals", op), "renameOutput": True,
              "outputKey": op} for op in ops]
    return wf.add(name, "n8n-nodes-base.switch", 3.2, {"rules": {"values": rules}, "looseTypeValidation": True,
                                                       "options": {}}, pos)


# ---------------------------------------------------------------- workflow
def wf0():
    w = WF("HmeWf0Label00000", "HME WF0 · Siapkan Label Gmail", "WF0_Siapkan_Label_Gmail.json")
    manual(w, "Jalankan Sekali", (0, 0))
    gmail_labels(w, "Ambil Label", (220, 0))
    code(w, "Label yang Belum Ada", ["wf0_label.js"], (440, 0))
    w.add("Buat Label", "n8n-nodes-base.gmail", 2.2,
          {"resource": "label", "operation": "create", "name": "={{ $json.name }}", "options": {}}, (660, 0),
          credentials=CRED_GMAIL, onError="continueRegularOutput")
    w.chain("Jalankan Sekali", "Ambil Label", "Label yang Belum Ada", "Buat Label")
    w.note("## WF0 · Siapkan Label Gmail\nJalankan **sekali** setelah kredensial Gmail HME tersambung.\n"
           "Membuat label `Sponsor/Tim 1–6`, `Sponsor/Tanpa Tim`, `Sponsor/Belum Terpetakan` yang dipakai WF2 & WF4.",
           (0, -260), 520, 200)
    return w


def wf1():
    w = WF("HmeWf1Draft00001", "HME WF1 · Siapkan Draft", "WF1_Siapkan_Draft.json")
    schedule(w, "Setiap Hari 06:00", "0 6 * * *", (0, 0), coalesce=True)
    manual(w, "Jalankan Manual", (0, 200))
    sheets_read(w, "Baca Config", "Config", (240, 100))
    sheets_read(w, "Baca Database", "Database", (460, 100))
    sheets_read(w, "Baca Template", "Template", (680, 100))
    sheets_read(w, "Baca Anggota", "Anggota", (900, 100))
    code(w, "Siapkan Draft", ["wf1_siapkan_draft.js"], (1120, 100))
    if_node(w, "Perlu AI?", "={{ !!$json._ai }}", (1340, 100))
    w.add("Kalimat AI (OpenRouter)", "n8n-nodes-base.httpRequest", 4.2, {
        "method": "POST", "url": "https://openrouter.ai/api/v1/chat/completions",
        "authentication": "genericCredentialType", "genericAuthType": "httpHeaderAuth",
        "sendBody": True, "specifyBody": "json",
        "jsonBody": "={{ JSON.stringify({ model: $json._ai.model, temperature: 0.3, max_tokens: 160, messages: $json._ai.messages }) }}",
        "options": {"batching": {"batch": {"batchSize": 5, "batchInterval": 1000}},
                    "response": {"response": {"neverError": True}}, "timeout": 30000}},
        (1560, -60), credentials=CRED_OPENROUTER, onError="continueRegularOutput")
    code(w, "Sisipkan Kalimat AI", ["wf1_sisipkan_ai.js"], (1780, -60))
    switch_op(w, "Rute", ["row", "id", "cfg", "log"], (2000, 100))
    sheets_update(w, "Tulis Baris Baru (row_number)", "Database", "row_number", (2240, -80))
    sheets_update(w, "Tulis Database (ID)", "Database", "ID", (2240, 60))
    sheets_update(w, "Reset Flag Config", "Config", "Key", (2240, 200), cols=CONFIG_COLS)
    log_append(w, "Tulis Log", (2240, 340))
    w.link("Setiap Hari 06:00", "Baca Config")
    w.link("Jalankan Manual", "Baca Config")
    w.chain("Baca Config", "Baca Database", "Baca Template", "Baca Anggota", "Siapkan Draft", "Perlu AI?")
    w.link("Perlu AI?", "Kalimat AI (OpenRouter)", 0)
    w.link("Perlu AI?", "Rute", 1)
    w.chain("Kalimat AI (OpenRouter)", "Sisipkan Kalimat AI", "Rute")
    for i, n in enumerate(["Tulis Baris Baru (row_number)", "Tulis Database (ID)", "Reset Flag Config", "Tulis Log"]):
        w.link("Rute", n, i)
    w.note("## WF1 · Siapkan Draft (06:00 + manual)\n"
           "1. Baca Config (berhenti jika PAUSE), Database, Template, Anggota.\n"
           "2. Isi kolom turunan yang kosong (ID, Nama Kontak, Nomor WA, Email Tujuan, Kanal, Segmen).\n"
           "3. Baris ber-PIC yang belum dihubungi: buat draft dari sheet Template, buat Link WA, set status.\n"
           "4. Draft yang sudah diedit tidak ditimpa (kosongkan Draft Pesan untuk membuat ulang).\n"
           "5. Tulis balik per ID (baris tanpa ID per nomor baris) + log ringkasan.\n"
           "AI (OpenRouter) hanya dipakai bila Config AI_PERSONALISASI = TRUE.", (0, -360), 760, 260)
    return w


def wf2():
    w = WF("HmeWf2Email00002", "HME WF2 · Kirim Email Pertama", "WF2_Kirim_Email.json")
    schedule(w, "Tiap 5 Menit (Sen–Jum)", "*/5 6-17 * * 1-5", (0, 0))
    sheets_read(w, "Baca Config", "Config", (220, 0))
    code(w, "Cek Jadwal & Jeda", ["wf2_cek_jadwal.js"], (440, 0))
    sheets_read(w, "Baca Log", "Log", (660, 0))
    sheets_read(w, "Baca Database", "Database", (880, 0))
    sheets_read(w, "Baca Anggota", "Anggota", (1100, 0))
    code(w, "Pilih Antrean", ["wf2_pilih_antrean.js"], (1320, 0))
    sheets_update(w, "Kunci Baris (Mengirim)", "Database", "ID", (1540, 0))
    gmail_send(w, "Kirim Email", (1760, 0), to="={{ $json._to }}", subject="={{ $json._subject }}",
               message="={{ $json._body }}", html=False, sender="={{ $json._sender }}", onError="continueErrorOutput")
    code(w, "Hasil Kirim", ["wf2_hasil_kirim.js"], (1980, -100))
    code(w, "Gagal Kirim", ["wf2_gagal_kirim.js"], (1980, 120))
    switch_op(w, "Rute", ["upd", "label", "cfg", "log"], (2200, 0))
    sheets_update(w, "Tulis Database (ID)", "Database", "ID", (2440, -160))
    gmail_labels(w, "Ambil Label", (2440, -20))
    code(w, "Siapkan Label", ["siapkan_label.js"], (2660, -20), replace={"__LABEL_SOURCE__": "$('Hasil Kirim').all()"})
    gmail_add_label(w, "Beri Label Tim", (2880, -20))
    sheets_update(w, "Isi TANGGAL_MULAI_EMAIL", "Config", "Key", (2440, 120), cols=CONFIG_COLS)
    log_append(w, "Tulis Log", (2440, 260))
    w.chain("Tiap 5 Menit (Sen–Jum)", "Baca Config", "Cek Jadwal & Jeda", "Baca Log", "Baca Database", "Baca Anggota",
            "Pilih Antrean", "Kunci Baris (Mengirim)", "Kirim Email")
    w.link("Kirim Email", "Hasil Kirim", 0)
    w.link("Kirim Email", "Gagal Kirim", 1)
    w.link("Hasil Kirim", "Rute")
    w.link("Gagal Kirim", "Rute")
    w.link("Rute", "Tulis Database (ID)", 0)
    w.link("Rute", "Ambil Label", 1)
    w.link("Rute", "Isi TANGGAL_MULAI_EMAIL", 2)
    w.link("Rute", "Tulis Log", 3)
    w.chain("Ambil Label", "Siapkan Label", "Beri Label Tim")
    w.note("## WF2 · Kirim Email Pertama\n"
           "Tiap 5 menit Senin–Jumat; hanya dalam Config JAM_KIRIM dan setelah jeda acak JEDA_EMAIL_MENIT.\n"
           "Kuota harian dari KUOTA_EMAIL (minggu ke-n sejak TANGGAL_MULAI_EMAIL) dikurangi email terkirim hari ini (Log).\n"
           "1 email per run: kunci baris (Mengirim) → kirim → Terkirim + Sudah dihubungi? + Gmail Thread ID.\n"
           "Tidak pernah ke Prioritas 1, tidak pernah 2× ke baris yang sudah punya Gmail Thread ID.\n"
           "TEST_MODE: semua email ke TEST_EMAIL dengan subjek [TEST], maks TEST_KUOTA_HARIAN/hari.",
           (0, -380), 760, 260)
    return w


def wf3():
    w = WF("HmeWf3WaTrack003", "HME WF3 · Pelacak Klik WA", "WF3_Pelacak_Klik_WA.json")
    w.add("Webhook /wa", "n8n-nodes-base.webhook", 2,
          {"httpMethod": "GET", "path": "wa", "responseMode": "responseNode", "options": {"ignoreBots": True}},
          (0, 0), webhookId=str(uuid.uuid5(uuid.NAMESPACE_URL, "hme/wf3/webhook-wa")))
    code(w, "Validasi Token", ["wf3_validasi.js"], (220, 0))
    if_node(w, "Token Valid?", "={{ $json.ok }}", (440, 0))
    sheets_read(w, "Baca Config", "Config", (660, -80))
    sheets_read(w, "Cari Baris", "Database", (880, -80), filters=[("ID", "={{ $('Validasi Token').first().json.id }}")])
    code(w, "Proses Klik", ["wf3_proses_klik.js"], (1100, -80))
    code(w, "Link Tidak Valid", ["wf3_link_tidak_valid.js"], (660, 160), lib=False)
    switch_op(w, "Jenis Respons", ["redirect", "html"], (1320, -80), field="_resp")
    w.add("Buka WhatsApp (302)", "n8n-nodes-base.respondToWebhook", 1.5,
          {"respondWith": "redirect", "redirectURL": "={{ $json.url }}", "options": {"responseCode": 302}},
          (1560, -180))
    w.add("Halaman Info", "n8n-nodes-base.respondToWebhook", 1.5,
          {"respondWith": "text", "responseBody": "={{ $json.html }}",
           "options": {"responseCode": "={{ $json.code }}",
                       "responseHeaders": {"entries": [{"name": "Content-Type", "value": "text/html; charset=utf-8"}]}}},
          (1560, 60))
    if_node(w, "Klik Pertama?", "={{ $json._catat }}", (1780, -180))
    sheets_update(w, "Tandai Sudah Dihubungi", "Database", "ID", (2000, -260))
    code(w, "Baris Log", ["wf3_ambil_log.js"], (2220, -180), lib=False)
    log_append(w, "Tulis Log", (2440, -180))
    w.chain("Webhook /wa", "Validasi Token", "Token Valid?")
    w.link("Token Valid?", "Baca Config", 0)
    w.link("Token Valid?", "Link Tidak Valid", 1)
    w.chain("Baca Config", "Cari Baris", "Proses Klik", "Jenis Respons")
    w.link("Jenis Respons", "Buka WhatsApp (302)", 0)
    w.link("Jenis Respons", "Halaman Info", 1)
    w.link("Link Tidak Valid", "Halaman Info")
    w.link("Buka WhatsApp (302)", "Klik Pertama?")
    w.link("Klik Pertama?", "Tandai Sudah Dihubungi", 0)
    w.link("Klik Pertama?", "Baris Log", 1)
    w.chain("Tandai Sudah Dihubungi", "Baris Log", "Tulis Log")
    w.note("## WF3 · Pelacak Klik WA\n`GET /webhook/wa?id=HME-0001&t=<token>`\n"
           "token = 16 karakter pertama HMAC-SHA256(ID, env HME_LINK_SECRET).\n"
           "Token salah → 403 tanpa mengubah data. Klik pertama → Sudah dihubungi? + Tgl Dihubungi + Terkirim, lalu 302 ke wa.me.\n"
           "Klik ulang tidak mengubah tanggal. Aktif hanya bila Config BASE_URL_PELACAK diisi URL publik n8n.",
           (0, -400), 760, 220)
    return w


def wf4():
    w = WF("HmeWf4Inbox00004", "HME WF4 · Pantau Inbox Sponsorship", "WF4_Pantau_Inbox.json")
    w.add("Email Masuk", "n8n-nodes-base.gmailTrigger", 1.4, {
        "pollTimes": {"item": [{"mode": "everyX", "value": 5, "unit": "minutes"}]},
        "simple": False, "filters": {"q": "in:inbox -from:me", "readStatus": "both"},
        "options": {"downloadAttachments": False}}, (0, 0), credentials=CRED_GMAIL)
    sheets_read(w, "Baca Config", "Config", (220, 0))
    sheets_read(w, "Baca Database", "Database", (440, 0))
    sheets_read(w, "Baca Anggota", "Anggota", (660, 0))
    gmail_labels(w, "Ambil Label", (880, 0))
    code(w, "Klasifikasi Email", ["wf4_klasifikasi.js"], (1100, 0))
    switch_op(w, "Rute", ["upd", "notify", "label", "log"], (1320, 0))
    sheets_update(w, "Tulis Database (ID)", "Database", "ID", (1560, -200))
    gmail_send(w, "Notifikasi PIC & Ketua", (1560, -60))
    code(w, "Siapkan Label", ["siapkan_label.js"], (1560, 80), replace={"__LABEL_SOURCE__": "$input.all()"})
    gmail_add_label(w, "Beri Label", (1780, 80))
    log_append(w, "Tulis Log", (1560, 220))
    w.chain("Email Masuk", "Baca Config", "Baca Database", "Baca Anggota", "Ambil Label", "Klasifikasi Email", "Rute")
    for i, n in enumerate(["Tulis Database (ID)", "Notifikasi PIC & Ketua", "Siapkan Label", "Tulis Log"]):
        w.link("Rute", n, i)
    w.link("Siapkan Label", "Beri Label")
    w.note("## WF4 · Pantau Inbox (poll 5 menit)\n"
           "Bounce → catat di Catatan, pindah ke email berikutnya (atau WA/Telepon), atau Hasil = Kontak tidak valid.\n"
           "Balasan → Ada Balasan + Tgl Balasan, notifikasi email ke PIC + ketua tim (TEST_MODE: ke TEST_EMAIL).\n"
           "Balasan otomatis/OOO → hanya log. Tidak cocok → label Sponsor/Belum Terpetakan + log (muncul di digest Kadiv).",
           (0, -340), 760, 200)
    return w


def wf5():
    w = WF("HmeWf5Digest0005", "HME WF5 · Digest Pagi", "WF5_Digest_Pagi.json")
    schedule(w, "Sen–Jum 07:00", "0 7 * * 1-5", (0, 0), coalesce=True)
    manual(w, "Jalankan Manual", (0, 200))
    sheets_read(w, "Baca Config", "Config", (240, 100))
    sheets_read(w, "Baca Database", "Database", (460, 100))
    sheets_read(w, "Baca Anggota", "Anggota", (680, 100))
    sheets_read(w, "Baca Log", "Log", (900, 100))
    code(w, "Susun Digest", ["wf5_susun_digest.js"], (1120, 100))
    gmail_send(w, "Kirim Digest", (1340, 100), onError="continueRegularOutput")
    w.link("Sen–Jum 07:00", "Baca Config")
    w.link("Jalankan Manual", "Baca Config")
    w.chain("Baca Config", "Baca Database", "Baca Anggota", "Baca Log", "Susun Digest", "Kirim Digest")
    w.note("## WF5 · Digest Pagi (Sen–Jum 07:00)\n"
           "Per anggota aktif: pesan WA pertama hari ini (maks WA_PER_ORANG_PER_HARI) dengan tombol Buka WA, "
           "Prioritas 1, telepon, follow up jatuh tempo, balasan email baru (khusus ketua tim).\n"
           "Kadiv: tugas per orang, FU menumpuk, email Belum Terpetakan, error dari Log.\n"
           "TEST_MODE: semua digest ke TEST_EMAIL (maks TEST_MAKS_DIGEST).", (0, -300), 760, 220)
    return w


def wf6():
    w = WF("HmeWf6Report0006", "HME WF6 · Laporan Mingguan", "WF6_Laporan_Mingguan.json")
    schedule(w, "Senin 08:00", "0 8 * * 1", (0, 0), coalesce=True)
    manual(w, "Jalankan Manual", (0, 200))
    sheets_read(w, "Baca Config", "Config", (240, 100))
    sheets_read(w, "Baca Database", "Database", (460, 100))
    sheets_read(w, "Baca Anggota", "Anggota", (680, 100))
    sheets_read(w, "Baca Log", "Log", (900, 100))
    code(w, "Susun Laporan", ["wf6_laporan.js"], (1120, 100))
    gmail_send(w, "Kirim ke Kadiv", (1340, 100))
    w.link("Senin 08:00", "Baca Config")
    w.link("Jalankan Manual", "Baca Config")
    w.chain("Baca Config", "Baca Database", "Baca Anggota", "Baca Log", "Susun Laporan", "Kirim ke Kadiv")
    w.note("## WF6 · Laporan Mingguan (Senin 08:00)\nPeriode Senin–Minggu sebelumnya, dikirim ke EMAIL_KADIV:\n"
           "dihubungi (email vs WA), follow up, balasan, bounce, nego/deal/nilai, per tim & per orang, 5 PIC teraktif, kuota email.",
           (0, -260), 760, 180)
    return w


def wf7():
    w = WF("HmeWf7ResetUji07", "HME WF7 · Reset Data Uji (sebelum go-live)", "WF7_Reset_Data_Uji.json")
    manual(w, "Jalankan Manual", (0, 0))
    sheets_read(w, "Baca Config", "Config", (220, 0))
    sheets_read(w, "Baca Log", "Log", (440, 0))
    sheets_read(w, "Baca Database", "Database", (660, 0))
    code(w, "Cari Baris Uji", ["wf7_reset.js"], (880, 0))
    switch_op(w, "Rute", ["upd", "log"], (1100, 0))
    sheets_update(w, "Kembalikan Baris", "Database", "ID", (1340, -80))
    log_append(w, "Tulis Log", (1340, 80))
    w.chain("Jalankan Manual", "Baca Config", "Baca Log", "Baca Database", "Cari Baris Uji", "Rute")
    w.link("Rute", "Kembalikan Baris", 0)
    w.link("Rute", "Tulis Log", 1)
    w.note("## WF7 · Reset Data Uji\nJalankan manual **sebelum** mengubah TEST_MODE ke FALSE.\n"
           "Mengembalikan semua baris yang punya event [TEST] di Log (centang, tanggal, thread, balasan, catatan bounce uji).\n"
           "Setelah itu jalankan WF1 agar Kanal, Email Tujuan, draft & link dihitung ulang.", (0, -260), 640, 180)
    return w


def wf8():
    w = WF("HmeWf8Obsidian08", "HME WF8 · Sinkron Obsidian", "WF8_Sinkron_Obsidian.json")
    schedule(w, "Pagi & Sore", "10 7,17 * * *", (0, 0), coalesce=True)
    manual(w, "Jalankan Manual", (0, 200))
    sheets_read(w, "Baca Config", "Config", (240, 100))
    sheets_read(w, "Baca Database", "Database", (460, 100))
    sheets_read(w, "Baca Anggota", "Anggota", (680, 100))
    sheets_read(w, "Baca Log", "Log", (900, 100))
    file_read(w, "Baca Catatan Lama", f"{VAULT}/**/*.md", (1120, 100))
    extract_text(w, "Ambil Teks Catatan", (1340, 100))
    code(w, "Susun Catatan", ["wf8_obsidian.js"], (1560, 100))
    to_text_file(w, "Jadikan Berkas", (1780, 100))
    file_write(w, "Tulis ke Vault", "={{ $('Susun Catatan').item.json.path }}", (2000, 100))
    code(w, "Ringkasan Sinkron", ["wf8_log.js"], (2220, 100), executeOnce=True)
    log_append(w, "Tulis Log", (2440, 100))
    w.link("Pagi & Sore", "Baca Config")
    w.link("Jalankan Manual", "Baca Config")
    w.chain("Baca Config", "Baca Database", "Baca Anggota", "Baca Log", "Baca Catatan Lama", "Ambil Teks Catatan",
            "Susun Catatan", "Jadikan Berkas", "Tulis ke Vault", "Ringkasan Sinkron", "Tulis Log")
    w.note("## WF8 · Sinkron Obsidian (07:10 & 17:10 + manual)\n"
           f"Menulis catatan Markdown ke vault `{VAULT}` (= Documents\\Obsidian\\HME di PC):\n"
           "`Perusahaan/` (baris ber-PIC), `Anggota/`, `Harian/<tanggal>`, `Dashboard Sponsor.md`.\n"
           "Bagian di bawah baris `%% n8n: ... %%` pada catatan lama dipertahankan (catatan manual tim).\n"
           "Hanya catatan yang isinya berubah yang ditulis ulang.", (0, -320), 760, 220)
    return w


def wf9():
    w = WF("HmeWf9TesEnv0009", "HME WF9 · Tes Lingkungan", "WF9_Tes_Lingkungan.json")
    manual(w, "Jalankan Manual", (0, 0))
    code(w, "Cek Lingkungan", ["wf9_tes.js"], (220, 0))
    code(w, "Catatan Tes Vault", ["wf9_catatan_tes.js"], (440, 0), lib=False)
    to_text_file(w, "Jadikan Berkas", (660, 0))
    file_write(w, "Tulis ke Vault", "={{ $('Catatan Tes Vault').item.json.path }}", (880, 0))
    file_read(w, "Baca Ulang", f"{VAULT}/Tes Koneksi n8n.md", (1100, 0))
    extract_text(w, "Ambil Teks", (1320, 0))
    code(w, "Cek Baca Vault", ["wf9_cek_baca.js"], (1540, 0), lib=False)
    w.chain("Jalankan Manual", "Cek Lingkungan", "Catatan Tes Vault", "Jadikan Berkas", "Tulis ke Vault", "Baca Ulang",
            "Ambil Teks", "Cek Baca Vault")
    w.note("## WF9 · Tes Lingkungan\nJalankan manual setelah instalasi/upgrade. Hasil `status: OK` berarti secret link, "
           "akses $env, zona waktu WIB, dan static data siap. Juga menulis `Tes Koneksi n8n.md` ke vault Obsidian. "
           "Tidak menyentuh Google.", (0, -220), 560, 170)
    return w


def wf_err():
    w = WF(ERROR_WF_ID, "HME · Error Handler", "WF_Error_Handler.json", error_wf=False)
    w.add("Error Trigger", "n8n-nodes-base.errorTrigger", 1, {}, (0, 0))
    w.add("Baca Config", "n8n-nodes-base.googleSheets", 4.7,
          {"authentication": "oAuth2", "resource": "sheet", "operation": "read", "documentId": DOC,
           "sheetName": sheet_rl("Config"), "options": {}}, (220, 0), credentials=CRED_SHEETS,
          executeOnce=True, alwaysOutputData=True, onError="continueRegularOutput")
    code(w, "Format Error", ["err_format.js"], (440, 0))
    if_node(w, "Ada Penerima?", "={{ !!$json.to }}", (660, -80))
    gmail_send(w, "Email ke Kadiv", (880, -80), onError="continueRegularOutput")
    w.add("Baris Log", "n8n-nodes-base.code", 2,
          {"jsCode": "return $('Format Error').all().map((i) => ({ json: i.json._log }));"}, (660, 120))
    log_append(w, "Tulis Log", (880, 120), onError="continueRegularOutput")
    w.chain("Error Trigger", "Baca Config", "Format Error", "Ada Penerima?")
    w.link("Ada Penerima?", "Email ke Kadiv", 0)
    w.link("Format Error", "Baris Log")
    w.link("Baris Log", "Tulis Log")
    w.note("## Error Handler\nDipasang sebagai *Error workflow* di semua workflow HME.\n"
           "Mengirim email ke Config EMAIL_KADIV (cadangan: env HME_EMAIL_KADIV) dan mencatat di Log.",
           (0, -240), 560, 160)
    return w


def main(argv=None):
    global SHEET_ID, DOC, OUT
    ap = argparse.ArgumentParser(description="Bangun JSON workflow n8n HME")
    ap.add_argument("--out", type=Path, default=OUT, help="folder keluaran JSON (default: workflows/)")
    ap.add_argument("--sheet-id", default=SHEET_ID, help="ID Google Sheet (default: HME_SHEET_ID di .env)")
    args = ap.parse_args(argv)
    SHEET_ID, OUT = args.sheet_id, args.out
    DOC = make_doc(SHEET_ID)
    OUT.mkdir(parents=True, exist_ok=True)
    built = [wf0(), wf1(), wf2(), wf3(), wf4(), wf5(), wf6(), wf7(), wf8(), wf9(), wf_err()]
    for old in OUT.glob("*.json"):
        old.unlink()
    for w in built:
        names = [n["name"] for n in w.nodes]
        assert len(names) == len(set(names)), f"nama node ganda di {w.name}"
        for a, c in w.conns.items():
            assert a in names, f"{w.name}: koneksi dari node tak dikenal {a}"
            for outs in c["main"]:
                for t in outs:
                    assert t["node"] in names, f"{w.name}: koneksi ke node tak dikenal {t['node']}"
        (OUT / w.file).write_text(json.dumps(w.to_json(), ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"{w.file:38s} {len(w.nodes):3d} node")
    print(f"Spreadsheet: {SHEET_ID}")


if __name__ == "__main__":
    main()
