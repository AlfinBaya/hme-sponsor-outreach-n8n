// WF5 — Digest pagi per anggota + ringkasan Kadiv (PRD §7 WF5)
const cfg = hmeConfig($('Baca Config').all());
if (cfg.bool('PAUSE')) return [];
const TEST = cfg.bool('TEST_MODE', true);
const now = hmeNow();
const today = hmeToday();
const sejak = prevWorkday(today);
const rows = $('Baca Database').all().map((i) => i.json).filter((r) => s(r.Company));
const ang = hmeAnggota($('Baca Anggota').all());
const logs = jsonOf($('Baca Log').all()).filter((l) => s(l.Timestamp));
const secret = linkSecret();
const nWA = cfg.int('WA_PER_ORANG_PER_HARI', 5);
const nTel = cfg.int('TELEPON_PER_ORANG_PER_HARI', 3);
const fuMax = cfg.int('FU_MENUMPUK', 5);
const sheetUrl = cfg.str('LINK_SHEET', SHEET_URL);
const pelacak = !!(cfg.str('BASE_URL_PELACAK') && secret);
const testEmail = cfg.str('TEST_EMAIL');
const tgl = fmtTgl(today);
const a_ = (href, teks) => `<a href="${esc(href)}">${esc(teks)}</a>`;

function jatuhTempo(r) {
  if (!asBool(r['Sudah dihubungi?']) || s(r.Hasil)) return '';
  let due = asDate(r['Follow Up Berikutnya']);
  if (!due) {
    const h = asDate(r['Tgl Dihubungi']);
    if (!h) return '';
    const k = asDate(r['Tgl Follow Up Terakhir']);
    const base = k && k > h ? k : h;
    due = addWorkdays(base, asBool(r['Follow Up 2']) ? 5 : /^ya/i.test(s(r['Alumni HME'])) ? 3 : 5);
  }
  return due;
}
function kontakSingkat(r) {
  const bag = [];
  if (namaKontakBersih(r['Nama Kontak'])) bag.push(esc(r['Nama Kontak']));
  const hp = normalizeMobile(r['Nomor WA']);
  const tujuan = TEST ? normalizeMobile(cfg.str('TEST_WA')) : hp;
  if (hp) bag.push(tujuan ? a_(waDirectLink(tujuan, ''), '+' + hp) : esc('+' + hp));
  const em = parseEmails(r['Email Tujuan'])[0];
  if (em) bag.push(esc(em));
  return bag.join(' · ') || '<i>kontak belum lengkap</i>';
}
const pending = (r) => !asBool(r['Sudah dihubungi?']) && !asBool(r['Jangan Otomatis']) && !s(r.Hasil);

const tugas = {};
for (const a of ang.list) tugas[a.nama.toLowerCase()] = { a, wa: [], p1: [], tel: [], fu: [], bal: [] };
for (const r of [...rows].sort(urutAntrean)) {
  const t = tugas[s(r.PIC).toLowerCase()];
  if (!t) continue;
  const st = s(r['Status Otomasi']);
  const kanal = s(r.Kanal);
  if (pending(r)) {
    if (st === 'Draft siap' && kanal === 'WA') t.wa.push(r);
    else if (st === 'Manual (P1)') t.p1.push(r);
    else if (st === 'Draft siap' && kanal === 'Telepon') t.tel.push(r);
  }
  const due = jatuhTempo(r);
  if (due && due <= today) t.fu.push({ r, due });
}
for (const r of rows) {
  if (!asBool(r['Ada Balasan'])) continue;
  const tb = asDate(r['Tgl Balasan']);
  if (!tb || tb < sejak) continue;
  const pic = ang.get(r.PIC);
  const ketua = [ang.ketua[teamKey(r.Tim)], pic ? ang.ketua[teamKey(pic.tim)] : null].filter(Boolean);
  for (const k of new Set(ketua)) tugas[k.nama.toLowerCase()].bal.push(r);
}

function bagianAnggota(t) {
  const isi = [];
  const wa = t.wa.slice(0, nWA);
  if (wa.length) {
    isi.push(`<h3 style="font-size:15px;margin:16px 0 4px">1. Pesan WA pertama hari ini (${wa.length})</h3>`
      + `<p style="margin:0 0 6px;color:#555">Klik <b>Buka WA</b>, periksa pesannya, lalu kirim.${pelacak ? ' Klik tercatat otomatis.' : ' Setelah terkirim, centang <b>Sudah dihubungi?</b> di sheet.'}</p>`
      + tabel(['Perusahaan', 'Kontak', ''], wa.map((r) => {
        const link = linkWA(cfg, r, secret, now);
        return [`${esc(r.Company)}<br><span style="color:#888">${esc(r.ID)}</span>`, esc(namaKontakBersih(r['Nama Kontak']) || '-'), link ? `<a href="${esc(link)}" style="background:#25d366;color:#fff;padding:4px 10px;border-radius:4px;text-decoration:none">Buka WA</a>` : '<i>Link belum tersedia</i>'];
      })));
  }
  const p1 = t.p1.slice(0, nWA);
  if (p1.length) {
    isi.push(`<h3 style="font-size:15px;margin:16px 0 4px">Prioritas 1: hubungi langsung (${t.p1.length})</h3>`
      + `<p style="margin:0 0 6px;color:#555">Alumni/mitra lama. Draft ada di kolom Draft Pesan; sesuaikan dulu sebelum dikirim.</p>`
      + tabel(['Perusahaan', 'Kanal', 'Kontak', ''], p1.map((r) => {
        const link = s(r.Kanal) === 'WA' ? linkWA(cfg, r, secret, now) : '';
        return [esc(r.Company), esc(r.Kanal), kontakSingkat(r), link ? a_(link, 'Buka WA') : ''];
      })));
  }
  const tel = t.tel.slice(0, nTel);
  if (tel.length) {
    isi.push(`<h3 style="font-size:15px;margin:16px 0 4px">2. Telepon (${tel.length})</h3>`
      + `<p style="margin:0 0 6px;color:#555">Tanyakan kontak PIC sponsorship/CSR; bahan bicara ada di kolom Draft Pesan.</p>`
      + tabel(['Perusahaan', 'Nomor kantor'], tel.map((r) => {
        const k = parseKontak(r['Kontak (Nomor – Nama/Jabatan)']);
        return [esc(r.Company), esc(k.offices.slice(0, 2).join(', ') || s(r['Kontak (Nomor – Nama/Jabatan)']).slice(0, 80))];
      })));
  }
  if (t.fu.length) {
    isi.push(`<h3 style="font-size:15px;margin:16px 0 4px">3. Follow up jatuh tempo (${t.fu.length})</h3>`
      + `<p style="margin:0 0 6px;color:#555">Setelah follow up, centang Follow Up 1/2 dan isi Tgl Follow Up Terakhir.</p>`
      + tabel(['Perusahaan', 'Kontak', 'Kontak terakhir', 'Tindakan'], t.fu.map(({ r }) => {
        const last = [asDate(r['Tgl Dihubungi']), asDate(r['Tgl Follow Up Terakhir'])].filter(Boolean).sort().pop();
        const ke = !asBool(r['Follow Up 1']) ? 'Follow Up 1' : !asBool(r['Follow Up 2']) ? 'Follow Up 2' : 'Sudah 2× FU: isi Hasil (mis. Tidak merespons)';
        return [esc(r.Company), kontakSingkat(r), esc(fmtTgl(last)), esc(ke)];
      })));
  }
  if (t.bal.length) {
    isi.push(`<h3 style="font-size:15px;margin:16px 0 4px">4. Balasan email baru untuk tim Anda (${t.bal.length})</h3>`
      + tabel(['Perusahaan', 'PIC', 'Tgl balasan', ''], t.bal.map((r) => [esc(r.Company), esc(r.PIC), esc(fmtTgl(asDate(r['Tgl Balasan']))),
        s(r['Gmail Thread ID']) ? a_(`https://mail.google.com/mail/?authuser=akun-sistem@example.com#all/${s(r['Gmail Thread ID'])}`, 'Buka thread') : ''])));
  }
  return isi;
}

const out = [];
const tanpaEmail = [];
const ringkasOrang = [];
let nTest = 0;
const maksTest = cfg.int('TEST_MAKS_DIGEST', 3);
for (const t of Object.values(tugas)) {
  const a = t.a;
  ringkasOrang.push([a, t]);
  if (!a.aktif || /kadiv/i.test(a.peran)) continue;
  const isi = bagianAnggota(t);
  if (!isi.length) continue;
  if (!a.email) tanpaEmail.push(a.nama);
  const to = TEST ? testEmail : a.email;
  if (!to) continue;
  if (TEST && nTest >= maksTest) continue;
  if (TEST) nTest++;
  const html = emailHtml(`Tugas sponsorship hari ini, ${tgl}`,
    `<p>Halo ${esc(a.namaLengkap)},</p>${TEST ? `<p style="background:#fff3cd;padding:6px">[TEST] Digest ini untuk <b>${esc(a.nama)}</b> (${esc(a.email || 'email belum diisi')}).</p>` : ''}`
    + isi.join('') + `<p>${a_(sheetUrl, 'Buka Google Sheet')} (filter kolom PIC = ${esc(a.nama)})</p>`);
  out.push({ json: { to, subject: `${TEST ? '[TEST] ' : ''}Tugas sponsorship ${tgl}${TEST ? ' untuk ' + a.nama : ''}`, html } });
}

// ---------- Ringkasan Kadiv
const kadivTo = TEST ? testEmail : cfg.str('EMAIL_KADIV') || (ang.kadiv && ang.kadiv.email) || '';
if (kadivTo) {
  const peringatan = [];
  if (!cfg.str('LINK_PROPOSAL')) peringatan.push('LINK_PROPOSAL di Config masih kosong, jadi draft belum dibuat.');
  if (TEST && !testEmail) peringatan.push('TEST_EMAIL kosong.');
  if (TEST && !normalizeMobile(cfg.str('TEST_WA'))) peringatan.push('TEST_WA kosong atau tidak valid.');
  if (!cfg.str('EMAIL_KADIV')) peringatan.push('EMAIL_KADIV di Config kosong.');
  const blmEmail = ang.list.filter((a) => a.aktif && !a.email).map((a) => a.nama);
  if (blmEmail.length) peringatan.push(`Anggota tanpa email (tidak menerima digest): ${blmEmail.join(', ')}.`);
  const tanpaId = rows.filter((r) => !s(r.ID)).length;
  if (tanpaId) peringatan.push(`${tanpaId} baris belum punya ID (akan diisi WF1 berikutnya).`);
  const mengirim = rows.filter((r) => s(r['Status Otomasi']) === 'Mengirim');
  if (mengirim.length) peringatan.push(`Status "Mengirim" tertahan: ${mengirim.map((r) => `${r.ID} ${r.Company}`).join('; ')}. Cek di Gmail Terkirim apakah email sudah keluar, lalu ubah status ke Terkirim (dan centang Sudah dihubungi?) atau Draft siap.`);

  const tabelOrang = tabel(['Nama', 'Peran', 'WA', 'P1', 'Telp', 'FU jatuh tempo', 'Balasan baru'], ringkasOrang
    .filter(([a]) => !/kadiv/i.test(a.peran))
    .map(([a, t]) => [esc(a.nama), esc(a.peran), String(Math.min(t.wa.length, nWA)) + (t.wa.length > nWA ? ` <span style="color:#888">/${t.wa.length}</span>` : ''),
      String(t.p1.length), String(Math.min(t.tel.length, nTel)),
      t.fu.length > fuMax ? `<b style="color:#c00">${t.fu.length} (menumpuk)</b>` : String(t.fu.length), String(t.bal.length)]));

  const pic = rows.filter((r) => s(r.PIC));
  const hit = (f) => pic.filter(f).length;
  const nilaiDeal = pic.filter((r) => s(r.Hasil) === 'Deal').reduce((x, r) => x + (Number(r['Nilai (Rp)']) || 0), 0);
  const statusList = ['Belum disiapkan', 'Draft siap', 'Manual (P1)', 'Mengirim', 'Terkirim', 'Bounce', 'Dilewati'];
  const angka = tabel([], [
    ['Baris ber-PIC', String(pic.length)],
    ['Sudah dihubungi', String(hit((r) => asBool(r['Sudah dihubungi?'])))],
    ['Ada balasan email', String(hit((r) => asBool(r['Ada Balasan'])))],
    ['Negosiasi / Deal / Ditolak', `${hit((r) => s(r.Hasil) === 'Negosiasi')} / ${hit((r) => s(r.Hasil) === 'Deal')} / ${hit((r) => s(r.Hasil) === 'Ditolak')}`],
    ['Nilai deal', fmtRp(nilaiDeal)],
    ['Status otomasi', statusList.map((x) => `${x}: ${hit((r) => s(r['Status Otomasi']) === x)}`).join(' · ')],
    ['Ber-PIC tanpa kontak', String(hit((r) => s(r.Kanal) === 'Tidak ada kontak'))],
  ]);
  const logBaru = logs.filter((l) => s(l.Timestamp).slice(0, 10) >= sejak);
  const emailKeluar = logBaru.filter((l) => s(l.Workflow) === 'WF2' && /Terkirim$/.test(s(l.Event))).length;
  const blmPeta = logBaru.filter((l) => /Belum Terpetakan/i.test(s(l.Event)));
  const masalah = logBaru.filter((l) => /gagal|error|peringatan/i.test(s(l.Event)));
  const daftarLog = (arr) => tabel(['Waktu', 'WF', 'ID', 'Event', 'Detail'], arr.slice(-20).map((l) => [esc(l.Timestamp), esc(l.Workflow), esc(l.ID), esc(l.Event), esc(s(l.Detail).slice(0, 200))]));

  const html = emailHtml(`Ringkasan Kadiv, ${tgl}`,
    `<p>Mode: <b>${TEST ? 'TEST_MODE (uji coba)' : 'Produksi'}</b> · Link WA: <b>${pelacak ? 'pelacak WF3' : 'wa.me langsung (centang manual)'}</b> · Email keluar sejak ${esc(fmtTgl(sejak))}: <b>${emailKeluar}</b></p>`
    + (peringatan.length ? `<div style="background:#fff3cd;padding:8px 12px;margin:8px 0"><b>Perlu perhatian</b><ul style="margin:4px 0">${peringatan.map((p) => `<li>${esc(p)}</li>`).join('')}</ul></div>` : '')
    + `<h3 style="font-size:15px;margin:16px 0 4px">Tugas per orang hari ini</h3>${tabelOrang}`
    + `<h3 style="font-size:15px;margin:16px 0 4px">Angka keseluruhan</h3>${angka}`
    + `<h3 style="font-size:15px;margin:16px 0 4px">Email belum terpetakan (${blmPeta.length})</h3>`
    + (blmPeta.length ? daftarLog(blmPeta) + '<p style="color:#555">Cek label <b>Sponsor/Belum Terpetakan</b> di Gmail sponsorship.</p>' : '<p>Tidak ada.</p>')
    + `<h3 style="font-size:15px;margin:16px 0 4px">Error &amp; peringatan dari Log (${masalah.length})</h3>`
    + (masalah.length ? daftarLog(masalah) : '<p>Tidak ada.</p>')
    + `<p>${a_(sheetUrl, 'Buka Google Sheet')}</p>`);
  out.push({ json: { to: kadivTo, subject: `${TEST ? '[TEST] ' : ''}Ringkasan sponsorship ${tgl}`, html } });
}
return out;
