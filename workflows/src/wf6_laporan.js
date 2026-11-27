// WF6 — Laporan mingguan ke Kadiv (Senin 08:00, periode Senin–Minggu sebelumnya)
const cfg = hmeConfig($('Baca Config').all());
if (cfg.bool('PAUSE')) return [];
const TEST = cfg.bool('TEST_MODE', true);
const today = hmeToday();
const akhir = DateTime.fromISO(today, { zone: 'UTC' }).minus({ days: 1 }).toFormat('yyyy-MM-dd');
const awal = DateTime.fromISO(today, { zone: 'UTC' }).minus({ days: 7 }).toFormat('yyyy-MM-dd');
const dalam = (d) => !!d && d >= awal && d <= akhir;
const rows = $('Baca Database').all().map((i) => i.json).filter((r) => s(r.Company));
const ang = hmeAnggota($('Baca Anggota').all());
const logs = jsonOf($('Baca Log').all()).filter((l) => dalam(s(l.Timestamp).slice(0, 10)));
const to = cfg.str('EMAIL_KADIV') || (ang.kadiv && ang.kadiv.email) || (TEST ? cfg.str('TEST_EMAIL') : '');
if (!to) return [];

const pic = rows.filter((r) => s(r.PIC));
const via = (r) => (s(r['Gmail Thread ID']) ? 'Email' : s(r.Kanal) === 'Telepon' ? 'Telepon' : 'WA/manual');
function hitung(list) {
  const h = { total: list.length, hubMinggu: 0, email: 0, wa: 0, fu: 0, bal: 0, totalHub: 0, nego: 0, deal: 0, nilai: 0, tolak: 0, tdk: 0, invalid: 0 };
  for (const r of list) {
    if (asBool(r['Sudah dihubungi?'])) h.totalHub++;
    if (dalam(asDate(r['Tgl Dihubungi']))) { h.hubMinggu++; if (via(r) === 'Email') h.email++; else h.wa++; }
    if (dalam(asDate(r['Tgl Follow Up Terakhir']))) h.fu++;
    if (dalam(asDate(r['Tgl Balasan']))) h.bal++;
    const hs = s(r.Hasil);
    if (hs === 'Negosiasi') h.nego++;
    if (hs === 'Deal') { h.deal++; h.nilai += Number(r['Nilai (Rp)']) || 0; }
    if (hs === 'Ditolak') h.tolak++;
    if (hs === 'Tidak merespons') h.tdk++;
    if (hs === 'Kontak tidak valid') h.invalid++;
  }
  return h;
}
const all = hitung(pic);
const bounce = logs.filter((l) => /Bounce$/.test(s(l.Event))).length;
const kolom = ['Total', 'Dihubungi minggu ini', 'FU minggu ini', 'Balasan', 'Total dihubungi', 'Nego', 'Deal', 'Nilai deal', 'Ditolak'];
const baris = (nama, h) => [nama, String(h.total), `${h.hubMinggu} <span style="color:#888">(email ${h.email}, WA/lain ${h.wa})</span>`, String(h.fu), String(h.bal), String(h.totalHub), String(h.nego), String(h.deal), fmtRp(h.nilai), String(h.tolak)];

const timMap = {};
for (const r of pic) (timMap[timPendek(r.Tim)] = timMap[timPendek(r.Tim)] || []).push(r);
const tabelTim = tabel(['Tim', ...kolom], Object.keys(timMap).sort().map((t) => baris(esc(t), hitung(timMap[t]))));

const orang = ang.list.filter((a) => !/kadiv/i.test(a.peran)).map((a) => ({ a, h: hitung(pic.filter((r) => s(r.PIC).toLowerCase() === a.nama.toLowerCase())) }));
const tabelOrang = tabel(['Nama', ...kolom], orang.map(({ a, h }) => baris(esc(a.nama), h)));
const top = [...orang].sort((x, y) => (y.h.hubMinggu + y.h.fu) - (x.h.hubMinggu + x.h.fu)).filter((o) => o.h.hubMinggu + o.h.fu > 0).slice(0, 5);

const harian = {};
for (const l of logs) if (s(l.Workflow) === 'WF2' && /Terkirim$/.test(s(l.Event))) { const d = s(l.Timestamp).slice(0, 10); harian[d] = (harian[d] || 0) + 1; }
const mulai = asDate(cfg.raw.TANGGAL_MULAI_EMAIL);
const kuotaList = parseKuota(cfg.str('KUOTA_EMAIL'));
const tabelKuota = tabel(['Tanggal', 'Email terkirim', 'Kuota'], Object.keys(harian).sort().map((d) => {
  const minggu = mulai ? Math.max(1, Math.floor(daysBetween(mulai, d) / 7) + 1) : 1;
  return [esc(fmtTgl(d)), String(harian[d]), String(TEST ? Math.min(kuotaUntukMinggu(kuotaList, minggu), cfg.int('TEST_KUOTA_HARIAN', 3)) : kuotaUntukMinggu(kuotaList, minggu))];
}));

const html = emailHtml(`Laporan mingguan sponsorship, ${fmtTgl(awal)} s.d. ${fmtTgl(akhir)}`,
  (TEST ? '<p style="background:#fff3cd;padding:6px">[TEST] Sistem masih dalam TEST_MODE.</p>' : '')
  + tabel([], [
    ['Dihubungi minggu ini', `<b>${all.hubMinggu}</b> (email ${all.email}, WA/telepon/manual ${all.wa})`],
    ['Follow up minggu ini', String(all.fu)],
    ['Balasan email minggu ini', String(all.bal)],
    ['Bounce minggu ini', String(bounce)],
    ['Negosiasi / Deal / Ditolak (saat ini)', `${all.nego} / ${all.deal} / ${all.tolak}`],
    ['Total nilai deal', `<b>${fmtRp(all.nilai)}</b>`],
    ['Tidak merespons / Kontak tidak valid', `${all.tdk} / ${all.invalid}`],
    ['Progres total', `${all.totalHub} dari ${all.total} baris ber-PIC sudah dihubungi`],
  ])
  + `<h3 style="font-size:15px;margin:16px 0 4px">5 PIC paling aktif</h3>`
  + (top.length ? `<ol>${top.map((o) => `<li>${esc(o.a.nama)}: ${o.h.hubMinggu} kontak baru, ${o.h.fu} follow up</li>`).join('')}</ol>` : '<p>Belum ada aktivitas minggu ini.</p>')
  + `<h3 style="font-size:15px;margin:16px 0 4px">Per tim</h3>${tabelTim}`
  + `<h3 style="font-size:15px;margin:16px 0 4px">Per orang</h3>${tabelOrang}`
  + `<h3 style="font-size:15px;margin:16px 0 4px">Kuota email</h3>`
  + (Object.keys(harian).length ? tabelKuota : '<p>Tidak ada email otomatis minggu ini.</p>')
  + `<p><a href="${esc(cfg.str('LINK_SHEET', SHEET_URL))}">Buka Google Sheet</a></p>`);
return [{ json: { to, subject: `${TEST ? '[TEST] ' : ''}Laporan mingguan sponsorship ${fmtTgl(awal)}–${fmtTgl(akhir)}`, html } }];
