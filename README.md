# HME ITB Sponsor Outreach Automation (n8n)

A set of n8n workflows that runs first-contact sponsor outreach for the Ekstrakampus (external affairs) division of HME ITB, the Electrical Engineering student association at Institut Teknologi Bandung. The division works from one Google Sheet of about 1,200 companies, split across 6 sector teams with 22 staff and interns.

The system:

- builds a WhatsApp and email draft for each company from message templates kept in the sheet;
- sends the first email automatically, with a weekly warm-up quota, sending hours, and random delays between messages;
- emails every member a morning digest with their tasks: WhatsApp links with the message already filled in, phone-only contacts, and follow-ups that are due;
- watches the sponsorship inbox for replies, bounces, and auto-replies, updates the sheet, and notifies the right team;
- sends a weekly report to the division head, and can sync per-company notes to an Obsidian vault.

Some steps stay manual on purpose. WhatsApp messages are never sent automatically: members open a `wa.me` link and press send themselves, so the division's numbers don't risk getting blocked. Follow-ups, replies, negotiation, and priority contacts (alumni and past partners) are handled by people.

## Architecture

```
 Google Sheets (database, config, templates, log, dashboard)
        ▲   │
        │   ▼
 ┌──────────────── n8n (Docker, localhost:5678) ────────────────┐
 │ WF1 Prepare drafts   WF2 Send email    WF3 WA click tracker   │
 │ WF4 Watch inbox      WF5 Morning digest WF6 Weekly report     │
 └──────────────────────────────────────────────────────────────┘
        │                    │                     │
   Gmail (send/read)    wa.me links opened      Digest & alerts
                        by members              to each member
```

## Workflows

| Workflow | Schedule | What it does |
|---|---|---|
| WF0 · Gmail labels | manual, once | Creates `Sponsor/Tim 1–6` and `Sponsor/Belum Terpetakan` labels |
| WF1 · Prepare drafts | 06:00 and manual | Fills IDs and derived columns, renders drafts from templates, builds WA links |
| WF2 · Send first email | every 5 min, Mon–Fri | One email per run, within the warm-up quota and sending hours |
| WF3 · WA click tracker | webhook `/webhook/wa` | Logs clicks on HMAC-signed WhatsApp links and ticks "contacted" in the sheet |
| WF4 · Watch inbox | every 5 min | Classifies replies, bounces, auto-replies, and unmapped mail |
| WF5 · Morning digest | 07:00 Mon–Fri | Per-member task email plus a summary for the division head |
| WF6 · Weekly report | Monday 08:00 | Progress report to the division head |
| WF7 · Reset test data | manual | Restores test rows before go-live |
| WF8 · Obsidian sync | 07:10 and 17:10 | Writes notes per company, member, and day to a vault |
| WF9 · Environment test | manual | Checks secrets, `$env`, time zone, and vault access |
| Error handler | automatic | Emails the division head when another workflow fails |

## Tech stack

- n8n, self-hosted with Docker Compose (time zone Asia/Jakarta)
- Google Sheets API and Gmail API over OAuth2
- JavaScript in n8n Code nodes, with shared logic in `workflows/src/lib.js` (contact parsing, phone normalization, channel and template selection, quotas, HMAC tokens)
- Python build scripts that assemble the workflow JSON from the source files and migrate the original Excel database into the sheet layout
- Optional AI-written opening lines through OpenRouter

## Repository layout

| Path | Contents |
|---|---|
| `workflows/*.json` | 11 workflows ready to import into n8n |
| `workflows/src/*.js` | Code-node sources; `lib.js` holds the shared logic |
| `scripts/` | `build_workflows.py` (assemble workflows), `prepare_sheet.py` (migrate Excel data), `make_sheet_template.py` (empty sheet template), `make_package.ps1` (zip for sharing) |
| `tests/` | Unit tests for `lib.js` and an end-to-end harness |
| `docs/` | Setup guide, member guide, and demo script (Indonesian) |
| `PRD.md` | Product requirements (Indonesian) |

## Running it

Full setup steps are in [docs/README_PAKET.md](docs/README_PAKET.md) and [docs/SETUP.md](docs/SETUP.md) (both in Indonesian). In short: copy `.env.example` to `.env`, create the Google Sheet from the template, rebuild the workflows with your sheet ID, start n8n with `docker compose up -d`, then import the credentials and workflows.

Unit tests for the shared library (needs Node.js and `luxon`):

```bash
npm install luxon
node tests/test_lib.js workflows/src/lib.js
```

## About this public copy

The spreadsheet ID and sender address are placeholders (`GANTI_DENGAN_ID_SPREADSHEET`, `akun-sistem@example.com`), and the test fixtures use invented names and phone numbers. Contact data, the `.env` file, and the Excel database are never committed.

Built by Alfin Geraldine Baya for HME ITB's BP Berkarya 2026/2027 board.
