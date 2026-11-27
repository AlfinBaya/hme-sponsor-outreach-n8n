// WF8 — Sinkron Obsidian: tulis catatan Markdown per perusahaan, per anggota, harian, dan dashboard ke vault.
// Bagian di bawah baris MARK pada catatan lama dipertahankan (catatan manual tim). Hanya catatan yang berubah ditulis.
const cfg = hmeConfig($('Baca Config').all());
if (cfg.bool('PAUSE')) return [];
const VAULT = '/home/node/obsidian';
const MARK = '%% n8n: semua di atas baris ini dibuat ulang otomatis setiap sinkron. Tulis catatan Anda di bawah baris ini. %%';
const TEST = cfg.bool('TEST_MODE', true);
const today = hmeToday();
const stamp = hmeNow().toFormat('yyyy-MM-dd HH:mm');
const sheetUrl = cfg.str('LINK_SHEET', SHEET_URL);
const HARI = ['', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
const BULAN = ['', 'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const tglPanjang = (iso) => { const d = DateTime.fromISO(iso, { zone: 'UTC' }); return `${HARI[d.weekday]}, ${d.day} ${BULAN[d.month]} ${d.year}`; };

const rows = $('Baca Database').all().map((i) => i.json).filter((r) => s(r.Company) && s(r.ID));
const ang = hmeAnggota($('Baca Anggota').all());
const logs = jsonOf($('Baca Log').all()).filter((l) => s(l.Timestamp));

// ---------- catatan lama (kunci di frontmatter → bagian manual)
const lama = {};
for (const it of $('Ambil Teks Catatan').all()) {
  const text = String((it.json && it.json.teks) || '').replace(/\r\n/g, '\n').replace(/^﻿/, '');
  if (!text.startsWith('---')) continue;
  const fm = text.match(/^---\n([\s\S]*?)\n---/);
  const m = fm && fm[1].match(/^kunci:\s*"?([^"\n]+?)"?\s*$/m);
  if (!m) continue;
  const i = text.indexOf(MARK);
  const b = it.binary && it.binary.data;
  lama[m[1]] = {
    text,
    manual: i >= 0 ? text.slice(i + MARK.length).replace(/^\n/, '') : '',
    file: b && b.fileName ? `${s(b.directory) || ''}/${s(b.fileName)}`.replace(/^\/+/, '/').replace(/\/{2,}/g, '/') : '',
  };
}

// ---------- helper Markdown
const yq = (v) => JSON.stringify(s(v));
const ybool = (v) => (asBool(v) ? 'true' : 'false');
const ydate = (v) => asDate(v) || '';
const namaFile = (t) => s(t).replace(/[\\/:*?"<>|#^[\]]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90);
const sel = (t) => s(t).replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>') || '–';
const mdTabel = (head, rs) => (rs.length ? `| ${head.join(' | ')} |\n|${head.map(() => '---').join('|')}|\n${rs.map((r) => `| ${r.join(' | ')} |`).join('\n')}` : '_Tidak ada._');
const tagTim = (t) => (teamKey(t).startsWith('tim') ? teamKey(t).replace('tim', 'tim-') : 'tanpa-tim');
const fileRel = (r) => `Perusahaan/${r.ID} ${namaFile(r.Company)}.md`;
const linkPer = (r, diTabel) => `[[${r.ID} ${namaFile(r.Company)}${diTabel ? '\\|' : '|'}${s(r.Company).replace(/[[\]|]/g, ' ').trim()}]]`;
const linkAng = (n) => (s(n) ? `[[${namaFile(n)}]]` : '–');
const jatuhTempo = (r) => {
  if (!asBool(r['Sudah dihubungi?']) || s(r.Hasil)) return '';
  let due = asDate(r['Follow Up Berikutnya']);
  if (!due) {
    const h = asDate(r['Tgl Dihubungi']);
    if (!h) return '';
    const k = asDate(r['Tgl Follow Up Terakhir']);
    due = addWorkdays(k && k > h ? k : h, asBool(r['Follow Up 2']) ? 5 : /^ya/i.test(s(r['Alumni HME'])) ? 3 : 5);
  }
  return due;
};

const out = [];
const stat = { ditulis: 0, sama: 0, pindah: 0 };
function tulis(rel, kunci, body, manualAwal) {
  const old = lama[kunci];
  const content = `${body.trim()}\n\n${MARK}\n${old ? old.manual : manualAwal || '## Catatan\n\n'}`;
  const path = `${VAULT}/${rel}`;
  if (old && old.file && old.file !== path && !out.some((o) => o.json.path === old.file)) {
    out.push({ json: { path: old.file, content: `---\nkunci: dipindah\ntags: [dipindah]\n---\nCatatan ini sudah dipindah ke [[${rel.replace(/\.md$/, '').split('/').pop()}]] (beserta bagian Catatan). Berkas ini boleh dihapus.\n` } });
    stat.pindah++;
  }
  if (old && old.text === content && (!old.file || old.file === path)) { stat.sama++; return; }
  out.push({ json: { path, content } });
  stat.ditulis++;
}

// ---------- 1. Perusahaan
const logPerId = {};
for (const l of logs) if (s(l.ID)) (logPerId[s(l.ID)] = logPerId[s(l.ID)] || []).push(l);
const aktif = rows.filter((r) => s(r.PIC) || lama[`perusahaan/${r.ID}`]);
for (const r of aktif) {
  const due = jatuhTempo(r);
  const fu = Number(asBool(r['Follow Up 1'])) + Number(asBool(r['Follow Up 2']));
  const hp = normalizeMobile(r['Nomor WA']);
  const thread = s(r['Gmail Thread ID']);
  const fm = [
    '---', `kunci: perusahaan/${r.ID}`, `id: ${r.ID}`, `perusahaan: ${yq(r.Company)}`, `aliases: [${yq(r.Company)}]`,
    `tags: [sponsor, ${tagTim(r.Tim)}, prioritas-${s(r.Prioritas).toLowerCase().replace(/\s+/g, '-') || 'kosong'}]`,
    `prioritas: ${yq(r.Prioritas)}`, `tim: ${yq(timPendek(r.Tim))}`, `pic: ${yq(s(r.PIC) ? linkAng(r.PIC) : '')}`,
    `gelombang: ${yq(r.Gelombang)}`, `kanal: ${yq(r.Kanal)}`, `status: ${yq(r['Status Otomasi'])}`,
    `sudah_dihubungi: ${ybool(r['Sudah dihubungi?'])}`, `tgl_dihubungi: ${ydate(r['Tgl Dihubungi'])}`, `follow_up: ${fu}`,
    `tgl_fu_terakhir: ${ydate(r['Tgl Follow Up Terakhir'])}`, `fu_berikutnya: ${due}`, `hasil: ${yq(r.Hasil)}`,
    `bentuk_sponsor: ${yq(r['Bentuk Sponsor'])}`, `nilai: ${Number(r['Nilai (Rp)']) || 0}`, `ada_balasan: ${ybool(r['Ada Balasan'])}`,
    `tgl_balasan: ${ydate(r['Tgl Balasan'])}`, `alumni: ${/^ya/i.test(s(r['Alumni HME'])) ? 'true' : 'false'}`, `sektor: ${yq(r.Sektor)}`, '---',
  ].join('\n');
  const riwayat = (logPerId[s(r.ID)] || []).slice(-15).reverse()
    .map((l) => [sel(s(l.Timestamp).slice(0, 16)), sel(l.Workflow), sel(l.Event), sel(s(l.Detail).slice(0, 160))]);
  const draft = s(r['Draft Pesan']);
  const body = `${fm}
# ${s(r.Company)}

> [!summary] ${r.ID} · Prioritas ${s(r.Prioritas) || '–'} · ${timPendek(r.Tim)} · PIC ${linkAng(r.PIC)}
> **Status otomasi:** ${s(r['Status Otomasi']) || '–'} · **Kanal:** ${s(r.Kanal) || '–'} · **Hasil:** ${s(r.Hasil) || '–'}${due ? `\n> **Follow up berikutnya:** ${fmtTgl(due)}${due <= today ? ' (**jatuh tempo**)' : ''}` : ''}

## Kontak
| | |
|---|---|
| Nama kontak | ${sel(namaKontakBersih(r['Nama Kontak']))} |
| Nomor WA | ${hp ? `[+${hp}](https://wa.me/${hp})` : '–'} |
| Email tujuan | ${sel(r['Email Tujuan'])} |
| Semua kontak (sheet) | ${sel(r['Kontak (Nomor – Nama/Jabatan)'])} |
| Semua email (sheet) | ${sel(r.Email)} |
| Alumni HME | ${sel(r['Alumni HME'])} |
| Riwayat sponsor HME | ${sel(r['Riwayat Sponsor HME'])} |
| Sektor / sumber | ${sel([s(r.Sektor), s(r.Sumber).replace(/\n/g, ', ')].filter(Boolean).join(' · '))} |

## Progres
| Tahap | Keterangan |
|---|---|
| Dihubungi | ${asBool(r['Sudah dihubungi?']) ? `✓ ${fmtTgl(asDate(r['Tgl Dihubungi'])) || '(tanggal belum diisi)'}${thread ? ' · email' : ''}` : '–'} |
| Follow up | ${fu ? `${fu}× · terakhir ${fmtTgl(asDate(r['Tgl Follow Up Terakhir'])) || '–'}` : '–'} |
| Balasan email | ${asBool(r['Ada Balasan']) ? `✓ ${fmtTgl(asDate(r['Tgl Balasan']))}${thread ? ` · [buka thread](https://mail.google.com/mail/?authuser=akun-sistem@example.com#all/${thread})` : ''}` : '–'} |
| Hasil | ${sel(r.Hasil)}${s(r.Hasil) === 'Deal' ? ` · ${sel(r['Bentuk Sponsor'])} · ${fmtRp(r['Nilai (Rp)'])}` : ''} |
| Update | ${sel(r.Update)} |
| Catatan data | ${sel(r.Catatan)} |

## Riwayat otomasi
${mdTabel(['Waktu', 'WF', 'Event', 'Detail'], riwayat)}
${draft ? `\n> [!quote]- Draft pesan (${s(r.Kanal) || '-'})${s(r['Draft Subjek']) ? `\n> **Subjek:** ${s(r['Draft Subjek'])}\n>` : ''}\n${draft.split('\n').map((l) => `> ${l}`).join('\n')}\n` : ''}`;
  tulis(fileRel(r), `perusahaan/${r.ID}`, body);
}

// ---------- 2. Anggota
for (const a of ang.list) {
  if (/kadiv/i.test(a.peran)) continue;
  const milik = rows.filter((r) => s(r.PIC).toLowerCase() === a.nama.toLowerCase()).sort(urutAntrean);
  const pending = (r) => !asBool(r['Sudah dihubungi?']) && !asBool(r['Jangan Otomatis']) && !s(r.Hasil);
  const wa = milik.filter((r) => pending(r) && s(r['Status Otomasi']) === 'Draft siap' && s(r.Kanal) === 'WA');
  const tel = milik.filter((r) => pending(r) && s(r['Status Otomasi']) === 'Draft siap' && s(r.Kanal) === 'Telepon');
  const p1 = milik.filter((r) => pending(r) && s(r['Status Otomasi']) === 'Manual (P1)');
  const fu = milik.filter((r) => { const d = jatuhTempo(r); return d && d <= today; });
  const anggotaTim = /staf/i.test(a.peran) ? ang.list.filter((x) => x.tim && teamKey(x.tim) === teamKey(a.tim) && x.nama !== a.nama) : [];
  const daftar = (arr, n) => (arr.length ? arr.slice(0, n).map((r) => `- ${linkPer(r)}`).join('\n') + (arr.length > n ? `\n- … dan ${arr.length - n} lainnya` : '') : '- _Tidak ada._');
  const fmA = ['---', `kunci: anggota/${a.nama}`, `nama: ${yq(a.nama)}`, `nama_lengkap: ${yq(a.namaLengkap)}`, `peran: ${yq(a.peran)}`,
    `tim: ${yq(timPendek(a.tim))}`, 'tags: [anggota]', `jumlah_perusahaan: ${milik.length}`,
    `sudah_dihubungi: ${milik.filter((r) => asBool(r['Sudah dihubungi?'])).length}`, `fu_jatuh_tempo: ${fu.length}`, '---'].join('\n');
  const body = `${fmA}
# ${a.namaLengkap}${a.namaLengkap !== a.nama ? ` (${a.nama})` : ''}

**Peran:** ${a.peran || '–'} · **Tim:** ${s(a.tim) || '–'}${anggotaTim.length ? ` · **Anggota tim:** ${anggotaTim.map((x) => linkAng(x.nama)).join(', ')}` : ''}

## Tugas saat ini
**Pesan WA pertama (${wa.length})**
${daftar(wa, cfg.int('WA_PER_ORANG_PER_HARI', 5))}

**Prioritas 1 (${p1.length})**
${daftar(p1, 10)}

**Telepon (${tel.length})**
${daftar(tel, cfg.int('TELEPON_PER_ORANG_PER_HARI', 3))}

**Follow up jatuh tempo (${fu.length})**
${daftar(fu, 20)}

## Semua perusahaan (${milik.length})
${mdTabel(['Perusahaan', 'Status', 'Kanal', 'Dihubungi', 'FU berikutnya', 'Hasil'], milik.map((r) => [linkPer(r, true), sel(r['Status Otomasi']), sel(r.Kanal), asBool(r['Sudah dihubungi?']) ? sel(fmtTgl(asDate(r['Tgl Dihubungi'])) || '✓') : '–', sel(fmtTgl(jatuhTempo(r))), sel(r.Hasil)]))}`;
  tulis(`Anggota/${namaFile(a.nama)}.md`, `anggota/${a.nama}`, body);
}

// ---------- 3. Harian (hari ini)
const logHari = logs.filter((l) => s(l.Timestamp).startsWith(today));
const byId = {};
for (const r of rows) byId[s(r.ID)] = r;
const dihubungiHari = rows.filter((r) => asDate(r['Tgl Dihubungi']) === today);
const balasHari = rows.filter((r) => asDate(r['Tgl Balasan']) === today);
const fmH = ['---', `kunci: harian/${today}`, `tanggal: ${today}`, 'tags: [harian]', `dihubungi: ${dihubungiHari.length}`,
  `email_terkirim: ${logHari.filter((l) => s(l.Workflow) === 'WF2' && /Terkirim$/.test(s(l.Event))).length}`, `balasan: ${balasHari.length}`, '---'].join('\n');
const bodyH = `${fmH}
# ${tglPanjang(today)}
${TEST ? '\n> [!warning] Sistem masih dalam TEST_MODE (uji coba).\n' : ''}
## Dihubungi hari ini (${dihubungiHari.length})
${dihubungiHari.length ? dihubungiHari.map((r) => `- ${linkPer(r)} · ${linkAng(r.PIC)} · ${s(r['Gmail Thread ID']) ? 'email' : s(r.Kanal) || '-'}`).join('\n') : '- _Belum ada._'}

## Balasan email hari ini (${balasHari.length})
${balasHari.length ? balasHari.map((r) => `- ${linkPer(r)} · ${linkAng(r.PIC)}`).join('\n') : '- _Belum ada._'}

## Aktivitas otomasi
${mdTabel(['Waktu', 'WF', 'Perusahaan', 'Event', 'Detail'], logHari.map((l) => [sel(s(l.Timestamp).slice(11, 16)), sel(l.Workflow), byId[s(l.ID)] ? linkPer(byId[s(l.ID)], true) : sel(l.Company), sel(l.Event), sel(s(l.Detail).slice(0, 140))]))}

_Diperbarui ${stamp} WIB._`;
tulis(`Harian/${today}.md`, `harian/${today}`, bodyH, '## Catatan harian\n\n');

// ---------- 4. Dashboard
const pic = rows.filter((r) => s(r.PIC));
const hit = (arr) => ({
  total: arr.length, hub: arr.filter((r) => asBool(r['Sudah dihubungi?'])).length, bal: arr.filter((r) => asBool(r['Ada Balasan'])).length,
  nego: arr.filter((r) => s(r.Hasil) === 'Negosiasi').length, deal: arr.filter((r) => s(r.Hasil) === 'Deal').length,
  nilai: arr.filter((r) => s(r.Hasil) === 'Deal').reduce((x, r) => x + (Number(r['Nilai (Rp)']) || 0), 0),
  fu: arr.filter((r) => { const d = jatuhTempo(r); return d && d <= today; }).length,
});
const persen = (h) => (h.total ? Math.round((h.hub / h.total) * 100) + '%' : '–');
const all = hit(pic);
const tims = {};
for (const r of pic) (tims[timPendek(r.Tim)] = tims[timPendek(r.Tim)] || []).push(r);
const orang = ang.list.filter((a) => !/kadiv/i.test(a.peran)).map((a) => [a, hit(pic.filter((r) => s(r.PIC).toLowerCase() === a.nama.toLowerCase()))]);
const fuList = pic.filter((r) => { const d = jatuhTempo(r); return d && d <= today; }).sort((x, y) => (jatuhTempo(x) < jatuhTempo(y) ? -1 : 1));
const bodyD = `---
kunci: dashboard
tags: [dashboard]
---
# Dashboard Sponsor

_Diperbarui ${stamp} WIB dari [Google Sheet](${sheetUrl})._${TEST ? ' **TEST_MODE aktif.**' : ''}

| Ber-PIC | Dihubungi | Progres | Ada balasan | Negosiasi | Deal | Nilai deal | FU jatuh tempo |
|---|---|---|---|---|---|---|---|
| ${all.total} | ${all.hub} | ${persen(all)} | ${all.bal} | ${all.nego} | ${all.deal} | ${fmtRp(all.nilai)} | ${all.fu} |

## Per tim
${mdTabel(['Tim', 'Ber-PIC', 'Dihubungi', 'Progres', 'Balasan', 'Nego', 'Deal', 'Nilai', 'FU jatuh tempo'], Object.keys(tims).sort().map((t) => { const h = hit(tims[t]); return [t, h.total, h.hub, persen(h), h.bal, h.nego, h.deal, fmtRp(h.nilai), h.fu].map(String); }))}

## Per orang
${mdTabel(['Anggota', 'Ber-PIC', 'Dihubungi', 'Progres', 'Balasan', 'Nego', 'Deal', 'FU jatuh tempo'], orang.map(([a, h]) => [linkAng(a.nama), h.total, h.hub, persen(h), h.bal, h.nego, h.deal, h.fu > cfg.int('FU_MENUMPUK', 5) ? `**${h.fu}**` : h.fu].map(String)))}

## Follow up jatuh tempo (${fuList.length})
${fuList.length ? fuList.slice(0, 50).map((r) => `- ${linkPer(r)} · ${linkAng(r.PIC)} · sejak ${fmtTgl(jatuhTempo(r))}`).join('\n') : '- _Tidak ada._'}

Lihat juga: [[Beranda]] · [[Sponsor.base]] · [[${today}|Catatan hari ini]]`;
tulis('Dashboard Sponsor.md', 'dashboard', bodyD, '');

if (out.length) out[0].json._ringkas = `${stat.ditulis} catatan ditulis, ${stat.sama} tidak berubah${stat.pindah ? `, ${stat.pindah} dipindah` : ''}`;
return out;
