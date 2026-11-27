// Tes unit untuk workflows/src/lib.js — dijalankan dengan Node di dalam container n8n:
//   docker cp workflows n8n:/tmp/hme-src ; docker cp tests n8n:/tmp/hme-tests
//   docker exec n8n node /tmp/hme-tests/test_lib.js /tmp/hme-src/src/lib.js [/tmp/rows_python.json]
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const crypto = require('crypto');

function findLuxon() {
  const roots = ['/usr/local/lib/node_modules/n8n/node_modules'];
  for (const r of roots) {
    try { return require(path.join(r, 'luxon')); } catch (e) {}
    try {
      const pnpm = path.join(r, '.pnpm');
      const d = fs.readdirSync(pnpm).find((x) => x.startsWith('luxon@'));
      if (d) return require(path.join(pnpm, d, 'node_modules', 'luxon'));
    } catch (e) {}
  }
  return require('luxon');
}
const { DateTime } = findLuxon();

const libSrc = fs.readFileSync(process.argv[2], 'utf8');
const names = [...libSrc.matchAll(/^(?:function|const)\s+([A-Za-z0-9_]+)/gm)].map((m) => m[1]);
const factory = new Function('DateTime', '$env', `${libSrc}\nreturn { ${names.join(', ')} };`);
const L = factory(DateTime, { HME_LINK_SECRET: 'rahasia-uji' });

let n = 0;
function eq(a, b, msg) { assert.deepStrictEqual(a, b, msg); n++; }

// --- nomor (§6.2)
const K = (t) => L.parseKontak(t);
eq(K('0813-1111-2201 (Budi Santoso EL\'98 \u2013 Direktur Utama)').mobiles, ['6281311112201']);
eq(K('0813-1111-2201 (Budi Santoso EL\'98 \u2013 Direktur Utama)').nama, 'Budi Santoso');
eq(K('81200001121 (Kak Dimas)').mobiles, ['6281200001121']);
eq(K('81200001121 (Kak Dimas)').nama, 'Kak Dimas');
eq(K('83700036 (Siti Lestari (manajer promosi), Andi)').mobiles, []);
eq(K('83700036 (Siti Lestari (manajer promosi), Andi)').offices, ['83700036']);
eq(K('(62-21) 6500555\n\u2014 kontak lain:\n08161110569, 6500555 ext 109 (Bapak Rudi)').mobiles, ['628161110569']);
eq(K('.+62-22-4500404  +62-22-7200757').offices, ['62224500404', '62227200757']);
eq(K('(+62-21) 5700 8822\n\u2014 kontak lain:\n6285600003089 (Pak Hendra)\n6281300004245 (Kak Rina)').mobiles, ['6285600003089', '6281300004245']);
eq(K('(+62-21) 5700 8822\n\u2014 kontak lain:\n6285600003089 (Pak Hendra)').nama, 'Pak Hendra');
eq(K('08119900277, 087800009900 (atau)').mobiles, ['628119900277', '6287800009900']);
eq(K('08119900277, 087800009900 (atau)').nama, '');
eq(K('089500005355 (Whatsapp)').nama, '');
eq(K('(085700008954) (Mba Tari)').mobiles, ['6285700008954']);
eq(K('(085700008954) (Mba Tari)').nama, 'Mba Tari');
eq(K('0881100 0366 (Ibu Wati)').mobiles, ['628811000366']);
eq(K('021  25500800').offices, ['02125500800']);
eq(K('021  25500800').mobiles, []);
eq(K('0811 1234567 0812 7654321').mobiles, ['628111234567', '628127654321']);
eq(K('Nadia Putri (nomor tidak ada)').mobiles, []);
eq(K('Pak Joko - 082100/780028 (nomor tidak ada)').offices, []);
eq(K('14000, +62-21-52990000').offices, ['14000', '622152990000']);
eq(K('0811-800-210 ( Agus Pratama (AgPr) EP\u201993 \u2013 Direktur Utama)').nama, 'Agus Pratama');
eq(K('0857-7900-3160 (Rara \u2013 narahubung untuk Bambang Wijaya EL90, Direktur)').nama, 'Rara');
eq(K('0811-800-669 (Eko Prasetyo Nugroho, alumni HME ITB 1986)').nama, 'Eko Prasetyo Nugroho');
eq(K('0812-9800-1983 (Marsma Dedi Kurniawan EL80an \u2013 Sekretaris)').nama, 'Marsma Dedi Kurniawan');
eq(K('089600005686, 081300007142 (Pak Slamet atau)\n082200009724 (Bu Ratna)').nama, 'Pak Slamet');
eq(K('08111000191 (cs : | wa :)').nama, '');
eq(K('+62 857-8000-4133 (Fajar Ramadhan)').mobiles, ['6285780004133']);
eq(K('811100030').mobiles, ['62811100030']);
eq(K('02150000789085500008444 (Whatsapp)').mobiles, ['6285500008444']);
eq(K('0811100012340217900245').mobiles, ['6281110001234']);
eq(K('02150009860215000088').offices, ['0215000986', '0215000088']);
eq(K('21500066 081300005058 (Ani)').mobiles, ['6281300005058']);
eq(K('21500066 081300005058 (Ani)').nama, 'Ani');
eq(K('0-800-18-18-818 (bukan Whatsapp)').mobiles, []);
eq(K('081200005001 ((Whatsapp) contohakun (LINE))').nama, '');
eq(L.makeSapaan('Bpk. Dodi', 'PT X'), 'Bpk. Dodi');
eq(L.makeSapaanSingkat('Bpk. Dodi'), 'Bapak');
eq(L.normalizeMobile('0812 3456 7890'), '6281234567890');
eq(L.normalizeMobile('+62 812-3456-7890'), '6281234567890');
eq(L.normalizeMobile('021-555'), '');
eq(L.parseEmails('Info.Sales@contoh.co.id\nsales.id@contoh.co.id; x@y.co.id.'), ['info.sales@contoh.co.id', 'sales.id@contoh.co.id', 'x@y.co.id']);

// --- kanal & segmen (§6.1, §6.3)
eq(L.decideKanal('628', 'a@b.c', [], 'WA'), 'WA');
eq(L.decideKanal('628', 'a@b.c', [], 'Email'), 'Email');
eq(L.decideKanal('', 'a@b.c', ['021'], 'WA'), 'Email');
eq(L.decideKanal('', '', ['021'], 'WA'), 'Telepon');
eq(L.decideKanal('', '', [], 'WA'), 'Tidak ada kontak');
eq(L.decideSegmen({ 'Alumni HME': "Ya (EL'98)", 'Riwayat Sponsor HME': 'x' }), 'alumni');
eq(L.decideSegmen({ 'Alumni HME': 'Bukan', 'Riwayat Sponsor HME': 'x' }), 'mitra_lama');
eq(L.decideSegmen({}), 'umum');
eq(L.initialStatus({ Prioritas: 1 }), 'Manual (P1)');
eq(L.initialStatus({ Prioritas: 'Tidak aktif' }), 'Dilewati');
eq(L.initialStatus({ Prioritas: '2', 'Jangan Otomatis': true }), 'Dilewati');
eq(L.initialStatus({ Prioritas: '2' }), 'Belum disiapkan');
eq(L.makeSapaan('', 'PT X'), 'Bapak/Ibu tim PT X');
eq(L.makeSapaan('Pak Budi', 'PT X'), 'Pak Budi');
eq(L.makeSapaan('Reza', 'PT X'), 'Bapak/Ibu Reza');
eq(L.makeSapaan('-', 'PT X'), 'Bapak/Ibu tim PT X');
eq(L.makeSapaanSingkat('Ibu Nadira'), 'Ibu');
eq(L.makeSapaanSingkat('Reza'), 'Bapak/Ibu');

// --- template
const t = 'Halo {{sapaan}},\n{{kalimat_personal}}\n\nIsi {{perusahaan}}.\n{{tautan_hme}}\nSalam {{waktu}}';
eq(L.renderTemplate(t, { sapaan: 'Pak A', kalimat_personal: '', perusahaan: 'PT X', tautan_hme: '' }), 'Halo Pak A,\n\nIsi PT X.\nSalam {{waktu}}');
eq(L.renderTemplate(t, { sapaan: 'Pak A', perusahaan: 'PT X', tautan_hme: 'IG' }).includes('{{kalimat_personal}}'), true);
eq(L.adaPlaceholder('a {{waktu}} b', ['waktu']), false);
eq(L.adaPlaceholder('a {{x}} b', ['waktu']), true);

// --- tanggal & kuota
eq(L.asDate(46336), '2026-11-10');
eq(L.asDate('10/11/2026'), '2026-11-10');
eq(L.asDate('2026-11-10 09:00:00'), '2026-11-10');
eq(L.addWorkdays('2026-11-13', 1), '2026-11-16');
eq(L.prevWorkday('2026-11-16'), '2026-11-13');
eq(L.kuotaUntukMinggu(L.parseKuota('1:10,2:20,3:30,4:40'), 1), 10);
eq(L.kuotaUntukMinggu(L.parseKuota('1:10,2:20,3:30,4:40'), 9), 40);
eq(L.parseJam('09:00-15:00'), [540, 900]);
eq(L.parseRange('3-8', 1, 2), [3, 8]);
eq(L.teamKey('Tim 4 \u2013 Manufaktur'), 'tim4');
eq(L.labelTim('Tim 4 \u2013 Manufaktur, Otomotif & Material'), 'Sponsor/Tim 4');

// --- HMAC sesuai crypto Node
for (const [k, m] of [['rahasia-uji', 'HME-0001'], ['', 'x'], ['k'.repeat(100), 'HME-1223'], ['kunci ✓', 'ü']]) {
  eq(L.hmacSha256Hex(k, m), crypto.createHmac('sha256', k).update(m).digest('hex'), `hmac ${k}`);
}
eq(L.hmacToken('HME-0001', 'rahasia-uji'), crypto.createHmac('sha256', 'rahasia-uji').update('HME-0001').digest('hex').slice(0, 16));

console.log(`OK: ${n} asersi lulus`);

// --- Bandingkan dengan hasil Python (opsional)
if (process.argv[3]) {
  const rows = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));
  let diff = 0;
  const kanal = {};
  for (const r of rows) {
    const k = L.parseKontak(r['Kontak (Nomor – Nama/Jabatan)']);
    const em = L.parseEmails(r.Email);
    const js = {
      'Nama Kontak': k.nama, 'Nomor WA': k.mobiles[0] || '', 'Email Tujuan': em[0] || '',
      Kanal: L.decideKanal(k.mobiles[0], em[0], k.offices, 'WA'), 'Segmen Template': L.decideSegmen(r), 'Status Otomasi': L.initialStatus(r),
    };
    kanal[js.Kanal] = (kanal[js.Kanal] || 0) + 1;
    for (const f of Object.keys(js)) {
      if (String(r[f] || '') !== js[f]) { diff++; if (diff <= 15) console.log(`BEDA ${r.ID} ${f}: py=${JSON.stringify(r[f])} js=${JSON.stringify(js[f])}`); }
    }
  }
  console.log(`Perbandingan Python vs JS: ${rows.length} baris, ${diff} perbedaan. Kanal(JS):`, kanal);
  if (diff) process.exit(1);
}
