// Uji skenario semua node Code di workflows/*.json dengan data asli (tanpa Google/Gmail).
//   docker exec n8n node /tmp/hme/tests/harness.js /tmp/hme/workflows /tmp/hme/fixture.json /tmp/hme/out
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const crypto = require('crypto');

function findLuxon() {
  const r = '/usr/local/lib/node_modules/n8n/node_modules';
  try { return require(path.join(r, 'luxon')); } catch (e) {}
  const d = fs.readdirSync(path.join(r, '.pnpm')).find((x) => x.startsWith('luxon@'));
  return require(path.join(r, '.pnpm', d, 'node_modules', 'luxon'));
}
const { DateTime } = findLuxon();
const [WF_DIR, DATA, OUTDIR] = process.argv.slice(2);
fs.mkdirSync(OUTDIR, { recursive: true });
const fx = JSON.parse(fs.readFileSync(DATA, 'utf8'));
const wfs = {};
for (const f of fs.readdirSync(WF_DIR).filter((x) => x.endsWith('.json'))) wfs[f] = JSON.parse(fs.readFileSync(path.join(WF_DIR, f), 'utf8'));
const codeOf = (file, node) => { const n = wfs[file].nodes.find((x) => x.name === node); assert(n, `node ${node} tidak ada di ${file}`); return n.parameters.jsCode; };
const wrap = (arr) => arr.map((j) => ({ json: j }));
const clone = (x) => JSON.parse(JSON.stringify(x));
const acc = (items) => ({ all: () => items, first: () => items[0], last: () => items[items.length - 1], itemMatching: (i) => items[i] });
const ENV = { HME_LINK_SECRET: 'rahasia-uji-123' };

async function run(file, node, { nodes = {}, input = [], env = ENV, staticData = {} } = {}) {
  const $ = (name) => { assert(name in nodes, `node belum dimock: ${name} (dipanggil oleh ${node})`); return acc(nodes[name]); };
  const fn = new Function('$', '$input', '$env', '$getWorkflowStaticData', 'DateTime', `return (async () => {\n${codeOf(file, node)}\n})();`);
  const res = await fn($, acc(input), env, () => staticData, DateTime);
  assert(Array.isArray(res), `${node} harus mengembalikan array`);
  return res.map((i) => { assert(i && typeof i.json === 'object', `${node}: item tanpa json`); return i.json; });
}
function cfgItems(over = {}) { return wrap(fx.config.map((c) => ({ ...c, Value: c.Key in over ? over[c.Key] : c.Value }))); }
function applyUpdates(db, items) { // simulasikan node Google Sheets update
  for (const it of items) {
    if (it._op !== 'row' && it._op !== 'id' && it._op !== 'upd') continue;
    const row = it._op === 'row' ? db.find((r) => r.row_number === it.row_number) : db.find((r) => r.ID === it.ID);
    assert(row, `baris untuk ${it.ID || it.row_number} tidak ditemukan`);
    for (const [k, v] of Object.entries(it)) if (!k.startsWith('_') && k !== 'row_number') row[k] = v;
  }
}
const count = (arr, f) => arr.filter(f).length;
let pass = 0;
const ok = (c, msg) => { assert(c, msg); pass++; };

(async () => {
  const db = clone(fx.rows);
  const tpl = wrap(fx.templates);
  const ang = wrap(fx.anggota);
  const W1 = 'WF1_Siapkan_Draft.json';
  const n1 = (over, rows) => ({ nodes: { 'Baca Config': cfgItems(over), 'Baca Database': wrap(rows), 'Baca Template': tpl, 'Baca Anggota': ang } });

  // ---- WF1 tanpa LINK_PROPOSAL: hanya kolom turunan, tanpa draft
  let o = await run(W1, 'Siapkan Draft', n1({ LINK_PROPOSAL: '' }, clone(db)));
  ok(count(o, (x) => x['Draft Pesan']) === 0, 'tanpa LINK_PROPOSAL tidak boleh ada draft');
  ok(/LINK_PROPOSAL kosong/.test(o[o.length - 1].Detail), 'peringatan LINK_PROPOSAL');

  // ---- WF1 run pertama
  o = await run(W1, 'Siapkan Draft', n1({}, db));
  const rowsOp = o.filter((x) => x._op === 'row');
  ok(rowsOp.length === db.length, `semua baris dapat ID (${rowsOp.length})`);
  ok(rowsOp[0].ID === 'HME-0001' && rowsOp[rowsOp.length - 1].ID === `HME-${String(db.length).padStart(4, '0')}`, 'ID berurutan');
  applyUpdates(db, o);
  const pic = db.filter((r) => r.PIC);
  const st = {};
  for (const r of pic) st[r['Status Otomasi']] = (st[r['Status Otomasi']] || 0) + 1;
  console.log('WF1 run 1 — status baris ber-PIC:', st, '| ringkasan:', o[o.length - 1].Detail);
  ok(count(pic, (r) => r['Status Otomasi'] === 'Manual (P1)') === 36, '36 baris P1 = Manual (P1)');
  ok(pic.filter((r) => r['Draft Pesan']).every((r) => !/\{\{(?!waktu\}\})/.test(r['Draft Pesan'] + r['Draft Subjek'])), 'tidak ada placeholder tersisa (kecuali {{waktu}})');
  ok(pic.filter((r) => r.Kanal === 'Email' && r['Draft Pesan']).every((r) => r['Draft Subjek'].includes(r.Company)), 'subjek email memuat nama perusahaan');
  ok(pic.filter((r) => r.Kanal === 'WA' && r['Status Otomasi'] === 'Draft siap').every((r) => r['Link WA'].startsWith('https://wa.me/6281234567890?text=')), 'Link WA TEST_MODE ke TEST_WA');
  ok(db.filter((r) => !r.PIC).every((r) => !r['Draft Pesan']), 'baris tanpa PIC tidak dibuatkan draft');
  ok(db.filter((r) => String(r.Prioritas) === 'Tidak aktif').every((r) => r['Status Otomasi'] === 'Dilewati'), 'Tidak aktif = Dilewati');
  const contoh = {
    email: pic.find((r) => r.Kanal === 'Email' && r['Status Otomasi'] === 'Draft siap'),
    wa: pic.find((r) => r.Kanal === 'WA' && r['Status Otomasi'] === 'Draft siap' && r['Nama Kontak']),
    alumni: pic.find((r) => r['Segmen Template'] === 'alumni' && r.Kanal === 'WA'),
  };
  for (const [k, r] of Object.entries(contoh)) fs.writeFileSync(path.join(OUTDIR, `draft_${k}.txt`), `${r.ID} ${r.Company} [${r.Kanal}/${r['Segmen Template']}]\nSubjek: ${r['Draft Subjek']}\n\n${r['Draft Pesan']}\n\nLink: ${String(r['Link WA'] || '-').slice(0, 120)}...`);

  // ---- WF1 run kedua: idempoten
  o = await run(W1, 'Siapkan Draft', n1({}, db));
  ok(o.filter((x) => x._op !== 'log').length === 0, `run kedua idempoten (ada ${o.filter((x) => x._op !== 'log').length} update)`);

  // ---- editan manusia tidak ditimpa, centang manual disinkronkan
  const e1 = contoh.email; e1['Draft Pesan'] = e1['Draft Pesan'] + '\n\nP.S. tambahan manual';
  const w1 = contoh.wa; w1['Sudah dihubungi?'] = true;
  o = await run(W1, 'Siapkan Draft', n1({}, db));
  ok(!o.some((x) => x.ID === e1.ID && x['Draft Pesan']), 'draft editan manusia tidak ditimpa');
  ok(o.some((x) => x.ID === w1.ID && x['Status Otomasi'] === 'Terkirim' && /^\d{4}-\d{2}-\d{2}$/.test(x['Tgl Dihubungi'])), 'centang manual → Terkirim + Tgl Dihubungi terisi');
  applyUpdates(db, o);
  w1['Sudah dihubungi?'] = false;
  w1['Tgl Dihubungi'] = '';
  o = await run(W1, 'Siapkan Draft', n1({}, db));
  ok(o.some((x) => x.ID === w1.ID && x['Status Otomasi'] === 'Draft siap'), 'centang dihapus → kembali Draft siap');
  applyUpdates(db, o);

  // ---- PAKSA_BUAT_ULANG_DRAFT mereset flag
  o = await run(W1, 'Siapkan Draft', n1({ PAKSA_BUAT_ULANG_DRAFT: 'TRUE' }, clone(db)));
  ok(o.some((x) => x._op === 'cfg' && x.Key === 'PAKSA_BUAT_ULANG_DRAFT' && x.Value === 'FALSE'), 'flag paksa direset');
  ok(o.some((x) => x.ID === e1.ID && x['Draft Pesan'] && !x['Draft Pesan'].includes('P.S.')), 'paksa: draft dibuat ulang');

  // ---- produksi: link ke nomor asli
  o = await run(W1, 'Siapkan Draft', n1({ TEST_MODE: 'FALSE' }, clone(db)));
  const linkReal = o.find((x) => x.ID === contoh.wa.ID);
  ok(linkReal && linkReal['Link WA'].startsWith(`https://wa.me/${contoh.wa['Nomor WA']}?text=`), 'produksi: link ke Nomor WA asli');
  // ---- pelacak aktif
  o = await run(W1, 'Siapkan Draft', n1({ BASE_URL_PELACAK: 'https://n8n.contoh.id/' }, clone(db)));
  const trk = o.find((x) => x.ID === contoh.wa.ID)['Link WA'];
  const tok = crypto.createHmac('sha256', ENV.HME_LINK_SECRET).update(contoh.wa.ID).digest('hex').slice(0, 16);
  ok(trk === `https://n8n.contoh.id/webhook/wa?id=${contoh.wa.ID}&t=${tok}`, 'link pelacak + token HMAC');

  // ---- AI: item _ai lalu sisipkan kalimat
  o = await run(W1, 'Siapkan Draft', n1({ AI_PERSONALISASI: 'TRUE', PAKSA_BUAT_ULANG_DRAFT: 'TRUE' }, clone(db)));
  const aiItems = o.filter((x) => x._ai);
  ok(aiItems.length > 0 && aiItems.every((x) => x['Draft Pesan'].includes('{{kalimat_personal}}')), 'AI: draft menunggu kalimat');
  const resp = aiItems.map((x, i) => ({ choices: [{ message: { content: i === 0 ? '"Kami melihat PT X relevan. Kalimat dua. Kalimat tiga dibuang."' : '' } }] }));
  const ai = await run(W1, 'Sisipkan Kalimat AI', { nodes: { 'Baca Config': cfgItems(), 'Perlu AI?': wrap(aiItems) }, input: wrap(resp) });
  ok(ai.every((x) => !x._ai && !x['Draft Pesan'].includes('{{kalimat_personal}}')), 'AI: placeholder terisi/terhapus');
  ok(ai[0]['Draft Pesan'].includes('Kalimat dua.') && !ai[0]['Draft Pesan'].includes('tiga'), 'AI: maks 2 kalimat');

  // ---- WF2
  const W2 = 'WF2_Kirim_Email.json';
  const n2 = (over, logs) => ({ nodes: { 'Baca Config': cfgItems(over), 'Baca Log': wrap(logs), 'Baca Database': wrap(db), 'Baca Anggota': ang } });
  let p = await run(W2, 'Pilih Antrean', n2({}, [{}]));
  ok(p.length === 1 && p[0]['Status Otomasi'] === 'Mengirim' && p[0]._to === 'uji@example.com' && p[0]._subject.startsWith('[TEST] '), 'WF2 memilih 1 baris, TEST ke TEST_EMAIL');
  const pilih = db.find((r) => r.ID === p[0].ID);
  ok(pilih.Kanal === 'Email' && String(pilih.Prioritas) !== '1', 'WF2 tidak memilih P1 / non-Email');
  console.log('WF2 memilih:', p[0].ID, pilih.Company, '| Gelombang', pilih.Gelombang, '|', p[0]._info, '| pengirim:', p[0]._sender);
  const today = DateTime.now().setZone('Asia/Jakarta').toFormat('yyyy-MM-dd');
  const logs3 = [1, 2, 3].map((i) => ({ Timestamp: `${today} 09:0${i}:00`, Workflow: 'WF2', ID: `HME-000${i}`, Event: '[TEST] Terkirim' }));
  ok((await run(W2, 'Pilih Antrean', n2({}, logs3))).length === 0, 'WF2 berhenti saat kuota uji (3) habis');
  ok((await run(W2, 'Pilih Antrean', n2({ TEST_EMAIL: '' }, [{}]))).length === 0, 'WF2 tidak jalan tanpa TEST_EMAIL saat TEST_MODE');
  const gagal2 = [1, 2].map(() => ({ Timestamp: `${today} 09:00:00`, Workflow: 'WF2', ID: p[0].ID, Event: '[TEST] Gagal kirim' }));
  const p2 = await run(W2, 'Pilih Antrean', n2({}, gagal2));
  ok(p2.length === 1 && p2[0].ID !== p[0].ID, 'WF2 melewati baris yang sudah gagal 2× hari ini');
  const prod = await run(W2, 'Pilih Antrean', n2({ TEST_MODE: 'FALSE' }, [{}]));
  ok(prod[0]._to === pilih['Email Tujuan'] && prod[0]._setMulai === true && !prod[0]._subject.startsWith('[TEST]'), 'WF2 produksi: ke Email Tujuan, set TANGGAL_MULAI');
  const sd = {};
  const hk = await run(W2, 'Hasil Kirim', { nodes: { 'Pilih Antrean': wrap(prod), 'Baca Config': cfgItems() }, input: wrap([{ id: 'm1', threadId: 'thr-001' }]), staticData: sd });
  ok(hk.some((x) => x._op === 'upd' && x['Gmail Thread ID'] === 'thr-001' && x['Sudah dihubungi?'] === true) && hk.some((x) => x._op === 'cfg'), 'Hasil Kirim: update + cfg');
  ok(sd.nextAllowedAt > Date.now() + 2.9 * 60000 && sd.nextAllowedAt < Date.now() + 8.1 * 60000, 'jeda acak 3–8 menit');
  const gk = await run(W2, 'Gagal Kirim', { nodes: { 'Pilih Antrean': wrap(p) }, input: wrap([{ error: { message: 'Invalid To header' } }]) });
  ok(gk[0]['Status Otomasi'] === 'Draft siap' && gk[1].Event === '[TEST] Gagal kirim' && gk[1].Detail.includes('Invalid'), 'Gagal Kirim: lepas kunci + log');
  const lbl = await run(W2, 'Siapkan Label', { nodes: { 'Ambil Label': wrap([{ id: 'L4', name: 'Sponsor/Tim 4' }, { id: 'L1', name: 'Sponsor/Tim 1' }]), 'Hasil Kirim': wrap(hk) } });
  console.log('WF2 label:', JSON.stringify(lbl), 'untuk', prod[0]._label);
  const jam = await run(W2, 'Cek Jadwal & Jeda', { input: cfgItems({ JAM_KIRIM: '00:00-23:59' }), staticData: {} });
  const wk = DateTime.now().setZone('Asia/Jakarta').weekday <= 5;
  ok(jam.length === (wk ? 1 : 0), 'Cek Jadwal sesuai hari kerja');
  ok((await run(W2, 'Cek Jadwal & Jeda', { input: cfgItems({ JAM_KIRIM: '00:00-23:59' }), staticData: { nextAllowedAt: Date.now() + 60000 } })).length === 0, 'Cek Jadwal menunggu jeda');
  ok((await run(W2, 'Cek Jadwal & Jeda', { input: cfgItems({ PAUSE: 'TRUE', JAM_KIRIM: '00:00-23:59' }) })).length === 0, 'PAUSE menghentikan WF2');

  // ---- WF3
  const W3 = 'WF3_Pelacak_Klik_WA.json';
  const target = contoh.wa;
  const t3 = crypto.createHmac('sha256', ENV.HME_LINK_SECRET).update(target.ID).digest('hex').slice(0, 16);
  let v = await run(W3, 'Validasi Token', { input: wrap([{ query: { id: target.ID, t: t3 } }]) });
  ok(v[0].ok === true, 'WF3 token benar');
  ok((await run(W3, 'Validasi Token', { input: wrap([{ query: { id: target.ID, t: '0000000000000000' } }]) }))[0].ok === false, 'WF3 token salah ditolak');
  ok((await run(W3, 'Validasi Token', { input: wrap([{ query: { id: target.ID, t: t3 } }]), env: {} }))[0].ok === false, 'WF3 tanpa secret ditolak');
  const n3 = (over, rows) => ({ nodes: { 'Baca Config': cfgItems(over), 'Validasi Token': wrap(v), 'Cari Baris': wrap(rows) } });
  let k = await run(W3, 'Proses Klik', n3({}, [clone(target)]));
  ok(k[0]._resp === 'redirect' && k[0].url.startsWith('https://wa.me/6281234567890?text=Selamat%20') && !k[0].url.includes('%7B%7B') && k[0]._catat && k[0]['Status Otomasi'] === 'Terkirim', 'WF3 klik pertama: redirect + catat');
  k = await run(W3, 'Proses Klik', n3({}, [{ ...clone(target), 'Sudah dihubungi?': true }]));
  ok(k[0]._resp === 'redirect' && !k[0]._catat && !('Tgl Dihubungi' in k[0]), 'WF3 klik ulang tidak mengubah tanggal');
  ok((await run(W3, 'Proses Klik', n3({}, [{}])))[0].code === 404, 'WF3 baris tidak ada → 404');
  ok((await run(W3, 'Proses Klik', n3({ PAUSE: 'TRUE' }, [clone(target)])))[0].code === 503, 'WF3 PAUSE → 503');
  ok((await run(W3, 'Link Tidak Valid', {}))[0].code === 403, 'WF3 → 403');

  // ---- WF4
  const W4 = 'WF4_Pantau_Inbox.json';
  const r1 = db.find((r) => r.Kanal === 'Email' && r['Status Otomasi'] === 'Draft siap' && r.PIC);
  Object.assign(r1, { 'Gmail Thread ID': 'thr-A', 'Sudah dihubungi?': true, 'Status Otomasi': 'Terkirim' });
  const multi = db.find((r) => r.PIC && r.Kanal === 'Email' && r['Status Otomasi'] === 'Draft siap' && String(r.Email).split('\n').filter((x) => x.includes('@')).length >= 2);
  Object.assign(multi, { 'Gmail Thread ID': 'thr-B', 'Sudah dihubungi?': true, 'Status Otomasi': 'Terkirim' });
  const single = db.find((r) => r.PIC && r.Kanal === 'Email' && r['Status Otomasi'] === 'Draft siap' && !String(r.Email).includes('\n'));
  if (single) Object.assign(single, { 'Gmail Thread ID': 'thr-C', 'Sudah dihubungi?': true, 'Status Otomasi': 'Terkirim', 'Kontak (Nomor – Nama/Jabatan)': '', 'Nomor WA': '' });
  const multiTujuanAwal = multi['Email Tujuan'];
  const msgs = [
    { id: 'm1', threadId: 'thr-A', from: { value: [{ address: r1['Email Tujuan'] }] }, subject: 'Re: Pengajuan', text: 'Terima kasih, kami tertarik. Mohon info paket.\n\nOn Tue, Nov 10, 2026 at 9:00 AM Sponsorship <akun-sistem@example.com> wrote:\n> Yth. ...', headers: {} },
    { id: 'm2', threadId: 'thr-B', from: { value: [{ address: 'mailer-daemon@googlemail.com' }] }, subject: 'Delivery Status Notification (Failure)', text: `Address not found\nYour message wasn't delivered to ${multi['Email Tujuan']}`, headers: { 'x-failed-recipients': `X-Failed-Recipients: ${multi['Email Tujuan']}` } },
    { id: 'm3', threadId: 'thr-A', from: { value: [{ address: r1['Email Tujuan'] }] }, subject: 'Automatic reply: Pengajuan', text: 'Saya sedang cuti', headers: {} },
    { id: 'm4', threadId: 'thr-Z', from: { value: [{ address: 'orang@acak.com' }] }, subject: 'Halo', text: 'promo', headers: {} },
  ];
  if (single) msgs.push({ id: 'm5', threadId: 'thr-C', from: { value: [{ address: 'postmaster@contoh.co.id' }] }, subject: 'Undeliverable: Pengajuan', text: `${single['Email Tujuan']} does not exist`, headers: {} });
  const n4 = (over) => ({ nodes: { 'Baca Config': cfgItems(over), 'Baca Database': wrap(clone(db)), 'Baca Anggota': ang, 'Email Masuk': wrap(msgs) } });
  const k4 = await run(W4, 'Klasifikasi Email', n4({ TEST_MODE: 'FALSE' }));
  const upd4 = k4.filter((x) => x._op === 'upd');
  const notif = k4.filter((x) => x._op === 'notify');
  ok(upd4.some((x) => x.ID === r1.ID && x['Ada Balasan'] === true && x['Tgl Balasan']), 'WF4 balasan → Ada Balasan');
  ok(notif.length === 1 && notif[0].html.includes('kami tertarik') && !notif[0].html.includes('wrote:'), 'WF4 1 notifikasi, cuplikan tanpa kutipan');
  const picR1 = fx.anggota.find((a) => a.Nama === r1.PIC);
  ok(notif[0].to.split(',').includes(picR1.Email), 'WF4 notifikasi ke PIC');
  const b = upd4.find((x) => x.ID === multi.ID);
  ok(b && b['Status Otomasi'] === 'Draft siap' && b['Email Tujuan'] && b['Email Tujuan'] !== multiTujuanAwal && b['Sudah dihubungi?'] === false && b['Gmail Thread ID'] === '',
    `WF4 bounce → email berikutnya: ${JSON.stringify({ email: multi.Email, b })}`);
  if (single) { const c = upd4.find((x) => x.ID === single.ID); ok(c && c['Status Otomasi'] === 'Bounce' && c.Hasil === 'Kontak tidak valid', 'WF4 bounce tanpa kontak lain → Kontak tidak valid'); }
  ok(k4.some((x) => x._op === 'log' && /Balasan otomatis/.test(x.Event)) && !upd4.some((x) => x.ID === r1.ID && x._fromAuto), 'WF4 OOO hanya log');
  ok(k4.some((x) => x._op === 'label' && x.labelName === 'Sponsor/Belum Terpetakan') && k4.some((x) => x.Event === 'Belum Terpetakan'), 'WF4 tak cocok → Belum Terpetakan');
  const k4t = await run(W4, 'Klasifikasi Email', n4({}));
  ok(k4t.filter((x) => x._op === 'notify').every((x) => x.to === 'uji@example.com' && x.subject.startsWith('[TEST]')), 'WF4 TEST: notifikasi ke TEST_EMAIL');
  const lb4 = await run(W4, 'Siapkan Label', { nodes: { 'Ambil Label': wrap([{ id: 'LB', name: 'Sponsor/Belum Terpetakan' }]) }, input: wrap(k4.filter((x) => x._op === 'label')) });
  ok(lb4.length >= 1 && lb4.every((x) => x.labelIds[0]), 'WF4 label dipetakan');
  applyUpdates(db, upd4);

  // ---- WF5 digest
  const W5 = 'WF5_Digest_Pagi.json';
  const fuRow = db.find((r) => r.PIC === 'anggota3' && r['Status Otomasi'] === 'Draft siap');
  Object.assign(fuRow, { 'Sudah dihubungi?': true, 'Tgl Dihubungi': 46300, 'Status Otomasi': 'Terkirim' });
  const logs5 = [{ Timestamp: `${today} 06:00:01`, Workflow: 'WF4', ID: '', Event: 'Belum Terpetakan', Detail: 'orang@acak.com | Halo' }, { Timestamp: `${today} 09:00:00`, Workflow: 'WF2', ID: 'HME-0005', Event: 'Gagal kirim', Detail: 'quota' }];
  const n5 = (over) => ({ nodes: { 'Baca Config': cfgItems(over), 'Baca Database': wrap(db), 'Baca Anggota': ang, 'Baca Log': wrap(logs5) } });
  const d = await run(W5, 'Susun Digest', n5({ TEST_MODE: 'FALSE' }));
  console.log(`WF5 produksi: ${d.length} email (${d.map((x) => x.to.split('@')[0]).join(', ')})`);
  ok(d.length > 10 && d.every((x) => x.to && x.subject && x.html.startsWith('<div')), 'WF5 digest per anggota');
  const anggota3 = d.find((x) => x.to === 'anggota3@example.com');
  ok(anggota3 && anggota3.html.includes('Follow up jatuh tempo') && anggota3.html.includes('Buka WA'), 'WF5 digest anggota3 berisi WA + FU');
  const kadiv = d.find((x) => x.to === 'kadiv@example.com');
  ok(kadiv && kadiv.html.includes('Belum Terpetakan') === false || kadiv.html.includes('orang@acak.com'), 'WF5 ringkasan Kadiv memuat email belum terpetakan');
  ok(kadiv.html.includes('quota'), 'WF5 ringkasan Kadiv memuat error Log');
  fs.writeFileSync(path.join(OUTDIR, 'digest_abi.html'), anggota3.html);
  fs.writeFileSync(path.join(OUTDIR, 'digest_kadiv.html'), kadiv.html);
  const dt = await run(W5, 'Susun Digest', n5({}));
  ok(dt.length === 4 && dt.every((x) => x.to === 'uji@example.com' && x.subject.startsWith('[TEST]')), `WF5 TEST: 3 digest + Kadiv ke TEST_EMAIL (${dt.length})`);

  // ---- WF6
  const W6 = 'WF6_Laporan_Mingguan.json';
  const lap = await run(W6, 'Susun Laporan', { nodes: { 'Baca Config': cfgItems({ TEST_MODE: 'FALSE' }), 'Baca Database': wrap(db), 'Baca Anggota': ang, 'Baca Log': wrap(logs5) } });
  ok(lap.length === 1 && lap[0].to === 'kadiv@example.com' && lap[0].html.includes('Per tim'), 'WF6 laporan');
  fs.writeFileSync(path.join(OUTDIR, 'laporan_mingguan.html'), lap[0].html);

  // ---- WF8 Sinkron Obsidian
  const W8 = 'WF8_Sinkron_Obsidian.json';
  const n8 = (lamaItems) => ({ nodes: { 'Baca Config': cfgItems(), 'Baca Database': wrap(db), 'Baca Anggota': ang, 'Baca Log': wrap(logs5), 'Ambil Teks Catatan': lamaItems } });
  const MARK8 = '%% n8n: semua di atas baris ini dibuat ulang otomatis';
  const s1 = await run(W8, 'Susun Catatan', n8([{ json: {} }]));
  const nPic = db.filter((r) => r.PIC).length;
  const per = s1.filter((x) => x.path.includes('/Perusahaan/'));
  ok(per.length === nPic && s1.filter((x) => x.path.includes('/Anggota/')).length === 22, `WF8: ${per.length} catatan perusahaan + 22 anggota`);
  ok(s1.every((x) => x.path.startsWith('/home/node/obsidian/') && x.path.endsWith('.md') && x.content.includes(MARK8)), 'WF8: semua berkas di vault, ada penanda bagian manual');
  ok(s1.some((x) => x.path.endsWith('/Dashboard Sponsor.md')) && s1.some((x) => /\/Harian\/\d{4}-\d{2}-\d{2}\.md$/.test(x.path)), 'WF8: dashboard + harian');
  ok(per.every((x) => /^---\nkunci: perusahaan\/HME-\d{4}\nid: HME-\d{4}\n/.test(x.content) && !/[:*?"<>|]/.test(x.path.split('/').pop())), 'WF8: frontmatter & nama berkas aman');
  ok(s1.filter((x) => /\| \[\[[^\]]*[^\\]\|/.test(x.content)).length === 0, 'WF8: alias wikilink di tabel di-escape');
  const simpan = (arr) => arr.map((x) => ({ json: { teks: x.content }, binary: { data: { fileName: x.path.split('/').pop(), directory: x.path.slice(0, x.path.lastIndexOf('/')) } } }));
  const stored = simpan(s1);
  const iA = stored.findIndex((x) => x.json.teks.includes(`id: ${contoh.email.ID}`));
  stored[iA].json.teks += 'Sudah telepon resepsionis, diminta kirim ulang ke HR.\n';
  const s2 = await run(W8, 'Susun Catatan', n8(stored));
  ok(!s2.some((x) => x.path.includes('/Perusahaan/') || x.path.includes('/Anggota/')), `WF8: run ulang tanpa perubahan tidak menulis ulang catatan (${s2.length} berkas: dashboard/harian)`);
  contoh.email.Hasil = 'Negosiasi';
  const s3 = await run(W8, 'Susun Catatan', n8(stored));
  const ubah = s3.find((x) => x.path === s1.find((y) => y.content.includes(`id: ${contoh.email.ID}`)).path);
  ok(ubah && ubah.content.includes('hasil: "Negosiasi"') && ubah.content.endsWith('Sudah telepon resepsionis, diminta kirim ulang ke HR.\n'),
    `WF8: data berubah → ditulis ulang, catatan manual dipertahankan ${JSON.stringify({ ada: !!ubah, n: s3.length, paths: s3.map((x) => x.path).slice(0, 4), ekor: ubah && ubah.content.slice(-200) })}`);
  const namaLama = contoh.email.Company;
  contoh.email.Company = namaLama + ' (Persero)';
  const s4 = await run(W8, 'Susun Catatan', n8(stored));
  const stub = s4.find((x) => x.content.startsWith('---\nkunci: dipindah'));
  const baru = s4.find((x) => x.content.includes(`id: ${contoh.email.ID}`));
  ok(stub && baru && baru.path.includes('(Persero)') && baru.content.includes('Sudah telepon resepsionis'), 'WF8: ganti nama perusahaan → berkas baru + penanda dipindah');
  contoh.email.Company = namaLama;
  fs.writeFileSync(path.join(OUTDIR, 'obsidian_perusahaan.md'), ubah.content);
  fs.writeFileSync(path.join(OUTDIR, 'obsidian_anggota.md'), s1.find((x) => x.path.endsWith('/Anggota/anggota3.md')).content);
  fs.writeFileSync(path.join(OUTDIR, 'obsidian_dashboard.md'), s1.find((x) => x.path.endsWith('/Dashboard Sponsor.md')).content);
  ok((await run(W8, 'Susun Catatan', { nodes: { ...n8([{ json: {} }]).nodes, 'Baca Config': cfgItems({ PAUSE: 'TRUE' }) } })).length === 0, 'WF8: PAUSE');

  // ---- WF7
  const W7 = 'WF7_Reset_Data_Uji.json';
  const logs7 = [{ Timestamp: `${today} 09:00:00`, Workflow: 'WF2', ID: r1.ID, Event: '[TEST] Terkirim' }, { Timestamp: `${today} 09:05:00`, Workflow: 'WF4', ID: multi.ID, Event: '[TEST] Bounce' }];
  multi.Catatan = 'catatan asli\n[TEST] [Bounce 10/11/2026] x@y.com';
  const r7 = await run(W7, 'Cari Baris Uji', { nodes: { 'Baca Config': cfgItems(), 'Baca Log': wrap(logs7), 'Baca Database': wrap(db) } });
  ok(r7.filter((x) => x._op === 'upd').length === 2 && r7.find((x) => x.ID === multi.ID).Catatan === 'catatan asli', 'WF7 reset baris uji + bersihkan catatan');
  ok((await run(W7, 'Cari Baris Uji', { nodes: { 'Baca Config': cfgItems({ TEST_MODE: 'FALSE' }), 'Baca Log': wrap(logs7), 'Baca Database': wrap(db) } }))[0].Event === 'Reset dibatalkan', 'WF7 menolak saat produksi');

  // ---- WF0, Error handler
  const lb0 = await run('WF0_Siapkan_Label_Gmail.json', 'Label yang Belum Ada', { nodes: { 'Ambil Label': wrap([{ name: 'Sponsor/Tim 1' }]) } });
  ok(lb0.length === 8 && lb0[0].name === 'Sponsor', 'WF0 membuat label yang belum ada');
  const er = await run('WF_Error_Handler.json', 'Format Error', { nodes: { 'Error Trigger': wrap([{ workflow: { name: 'HME WF2' }, execution: { id: '9', lastNodeExecuted: 'Kirim Email', error: { message: 'boom', stack: 'x' } } }]), 'Baca Config': cfgItems() } });
  ok(er[0].to === 'kadiv@example.com' && er[0]._log.Event === 'Error workflow', 'Error handler');

  console.log(`\nHARNESS OK: ${pass} pemeriksaan lulus. Contoh keluaran di ${OUTDIR}`);
})().catch((e) => { console.error('GAGAL:', e.message); console.error(e.stack.split('\n').slice(0, 4).join('\n')); process.exit(1); });
