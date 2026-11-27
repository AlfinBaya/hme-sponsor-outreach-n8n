// WF4 — klasifikasi email masuk: bounce / balasan otomatis / balasan / belum terpetakan (PRD §7 WF4)
const cfg = hmeConfig($('Baca Config').all());
if (cfg.bool('PAUSE')) return [];
const TEST = cfg.bool('TEST_MODE', true);
const today = hmeToday();
const AKUN = 'akun-sistem@example.com';
const rows = $('Baca Database').all().map((i) => i.json).filter((r) => s(r.ID));
const ang = hmeAnggota($('Baca Anggota').all());
const msgs = jsonOf($('Email Masuk').all());

const byThread = {};
const byEmail = {};
const urut = [...rows].sort((a, b) => Number(asBool(b['Sudah dihubungi?'])) - Number(asBool(a['Sudah dihubungi?'])));
for (const r of urut) {
  if (s(r['Gmail Thread ID'])) byThread[s(r['Gmail Thread ID'])] = r;
  for (const e of parseEmails(r['Email Tujuan']).concat(parseEmails(r.Email))) if (!byEmail[e]) byEmail[e] = r;
}

function header(m, nama) {
  const h = m.headers || {};
  const v = h[nama] !== undefined ? h[nama] : h[nama.toLowerCase()];
  return s(Array.isArray(v) ? v.join(', ') : v).replace(new RegExp('^' + nama + ':\\s*', 'i'), '');
}
function pengirim(m) {
  try { const a = m.from.value[0].address; if (a) return s(a).toLowerCase(); } catch (e) {}
  const t = s(m.from && m.from.text) || s(m.From) || header(m, 'from');
  return (parseEmails(t)[0] || '').toLowerCase();
}
function cuplikan(t) {
  let x = s(t).replace(/\r/g, '');
  x = x.split('\n').filter((l) => !/^\s*>/.test(l)).join('\n');
  const potong = x.search(/\n?\s*(On|Pada)\s[^\n]{0,160}?(wrote|menulis)\s*:|\n-{2,}\s*(Original Message|Pesan Asli)|\n(From|Dari):\s/i);
  if (potong > 0) x = x.slice(0, potong);
  x = x.replace(/\s+/g, ' ').trim();
  return x.length > 300 ? x.slice(0, 297) + '…' : x;
}
const out = [];
const log = (row, ev, det) => out.push({ json: logItem('WF4', row, ev, det, TEST) });
const label = (thread, nama) => { if (thread) out.push({ json: { _op: 'label', threadId: thread, labelName: nama } }); };
const BELUM = 'Sponsor/Belum Terpetakan';

for (const m of msgs) {
  const thread = s(m.threadId);
  const from = pengirim(m);
  if (!thread && !from) continue;
  if (from === AKUN) continue;
  const subject = s(m.subject || m.Subject);
  const text = s(m.text) || s(m.snippet);
  const bounce = /mailer-daemon|postmaster/i.test(from)
    || /delivery status notification|undeliver|delivery has failed|delivery failure|mail delivery (failed|subsystem)|returned mail|failure notice|tidak (dapat )?terkirim/i.test(subject);
  const auto = !bounce && (/automatic reply|auto[- ]?reply|autoreply|out of (the )?office|balasan otomatis|abwesenheit|\bOOO\b/i.test(subject)
    || /auto-(replied|generated)/i.test(header(m, 'auto-submitted')));

  if (bounce) {
    const kandidat = parseEmails(header(m, 'x-failed-recipients') + '\n' + text)
      .filter((e) => e !== AKUN && !/mailer-daemon|postmaster|google\.com$|googlemail\.com$/i.test(e));
    let row = byThread[thread] || null;
    if (!row) for (const e of kandidat) if (byEmail[e]) { row = byEmail[e]; break; }
    if (!row) { label(thread, BELUM); log(null, 'Belum Terpetakan (bounce)', `${from} | ${subject} | ${kandidat.join(', ')}`); continue; }
    const semua = parseEmails(row.Email);
    const cur = parseEmails(row['Email Tujuan'])[0] || '';
    const gagalAddr = TEST ? cur : kandidat.find((e) => e === cur || semua.includes(e)) || cur;
    const idx = semua.indexOf(gagalAddr);
    const next = semua.find((e, i) => i > idx && e !== gagalAddr) || '';
    const catatan = (s(row.Catatan) ? s(row.Catatan) + '\n' : '') + `${TEST ? '[TEST] ' : ''}[Bounce ${fmtTgl(today)}] ${gagalAddr}`;
    const upd = { _op: 'upd', ID: row.ID, Catatan: catatan };
    let ket;
    const ulang = { 'Gmail Thread ID': '', 'Sudah dihubungi?': false, 'Tgl Dihubungi': '' };
    if (next) { Object.assign(upd, ulang, { 'Email Tujuan': next, 'Status Otomasi': 'Draft siap' }); ket = `dikirim ulang ke ${next}`; }
    else if (normalizeMobile(row['Nomor WA'])) { Object.assign(upd, ulang, { Kanal: 'WA', 'Status Otomasi': 'Belum disiapkan', 'Draft Subjek': '', 'Draft Pesan': '', 'Link WA': '' }); ket = 'tidak ada email lain, beralih ke WA'; }
    else if (parseKontak(row['Kontak (Nomor – Nama/Jabatan)']).offices.length) { Object.assign(upd, ulang, { Kanal: 'Telepon', 'Status Otomasi': 'Belum disiapkan', 'Draft Subjek': '', 'Draft Pesan': '', 'Link WA': '' }); ket = 'tidak ada email lain, beralih ke Telepon'; }
    else { Object.assign(upd, { 'Status Otomasi': 'Bounce', Hasil: 'Kontak tidak valid' }); ket = 'tidak ada kontak lain, Hasil = Kontak tidak valid'; }
    Object.assign(row, upd);
    if (next || upd.Kanal) delete byThread[thread];
    out.push({ json: upd });
    label(thread, labelTim(row.Tim));
    log(row, 'Bounce', `${gagalAddr}: ${ket}`);
    continue;
  }

  let row = byThread[thread] || null;
  if (!row && from) row = byEmail[from] || null;
  if (!row) { label(thread, BELUM); log(null, 'Belum Terpetakan', `${from} | ${subject}`.slice(0, 300)); continue; }
  label(thread, labelTim(row.Tim));
  if (auto) { log(row, 'Balasan otomatis (diabaikan)', `${from} | ${subject}`); continue; }

  const upd = { _op: 'upd', ID: row.ID, 'Ada Balasan': true };
  if (!asDate(row['Tgl Balasan'])) upd['Tgl Balasan'] = today;
  Object.assign(row, upd);
  out.push({ json: upd });

  const pic = ang.get(row.PIC);
  const penerima = [pic, ang.ketua[teamKey(row.Tim)], pic ? ang.ketua[teamKey(pic.tim)] : null].filter((a) => a && a.email);
  const unik = [...new Map(penerima.map((a) => [a.email, a])).values()];
  const kadivEmail = cfg.str('EMAIL_KADIV') || (ang.kadiv && ang.kadiv.email) || '';
  const to = TEST ? cfg.str('TEST_EMAIL') : unik.map((a) => a.email).join(',') || kadivEmail;
  const cup = cuplikan(text);
  if (to) {
    const linkThread = `https://mail.google.com/mail/?authuser=${AKUN}#all/${thread}`;
    const html = emailHtml(`Balasan sponsor: ${s(row.Company)}`,
      `<p>Halo ${esc(unik.map((a) => a.namaLengkap).join(', ') || 'Tim')},</p>`
      + (TEST ? `<p style="background:#fff3cd;padding:6px">[TEST] Penerima asli: ${esc(unik.map((a) => a.email).join(', ') || kadivEmail || '-')}</p>` : '')
      + `<p><b>${esc(row.Company)}</b> membalas email sponsorship.</p>`
      + tabel([], [['Dari', esc(from)], ['Subjek', esc(subject)], ['PIC', esc(row.PIC)], ['Tim', esc(row.Tim)], ['ID', esc(row.ID)]])
      + `<blockquote style="border-left:3px solid #93c47d;margin:8px 0;padding:4px 12px;color:#333">${esc(cup) || '<i>(isi kosong)</i>'}</blockquote>`
      + `<p><a href="${esc(linkThread)}">Buka thread di Gmail sponsorship</a></p>`
      + `<p>Balas dari akun ${AKUN}, lalu perbarui kolom Hasil dan Update di sheet.</p>`);
    out.push({ json: { _op: 'notify', to, subject: `${TEST ? '[TEST] ' : ''}Balasan sponsor: ${s(row.Company)}`, html } });
  }
  log(row, 'Balasan', `${from} | ${subject}${to ? '' : ' | tidak ada penerima notifikasi (isi email anggota)'}`.slice(0, 500));
}
return out;
