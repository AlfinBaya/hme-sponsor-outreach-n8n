// WF2 — hitung kuota pemanasan & pilih 1 baris antrean email (PRD §7 WF2)
const cfg = hmeConfig($('Baca Config').all());
const TEST = cfg.bool('TEST_MODE', true);
const today = hmeToday();
if (TEST && !parseEmails(cfg.str('TEST_EMAIL')).length) return [];

let mulai = asDate(cfg.raw.TANGGAL_MULAI_EMAIL);
const setMulai = !mulai && !TEST;
if (!mulai) mulai = today;
const minggu = Math.max(1, Math.floor(daysBetween(mulai, today) / 7) + 1);
let kuota = kuotaUntukMinggu(parseKuota(cfg.str('KUOTA_EMAIL')), minggu);
if (TEST) kuota = Math.min(kuota, cfg.int('TEST_KUOTA_HARIAN', 3));

const logHariIni = jsonOf($('Baca Log').all()).filter((l) => s(l.Workflow) === 'WF2' && s(l.Timestamp).startsWith(today));
const terkirim = logHariIni.filter((l) => /Terkirim$/.test(s(l.Event))).length;
if (terkirim >= kuota) return [];
const gagal = {};
for (const l of logHariIni) if (/Gagal kirim/i.test(s(l.Event))) gagal[s(l.ID)] = (gagal[s(l.ID)] || 0) + 1;
const maksGagal = cfg.int('MAKS_GAGAL_PER_HARI', 2);
const wajibSetuju = cfg.bool('WAJIB_PERSETUJUAN');

const kandidat = $('Baca Database').all().map((i) => i.json).filter((r) =>
  s(r.ID) && s(r.PIC) && s(r.Kanal) === 'Email' && s(r['Status Otomasi']) === 'Draft siap'
  && !isP1(r) && !isTidakAktif(r) && !s(r.Hasil) && !s(r['Gmail Thread ID'])
  && !asBool(r['Sudah dihubungi?']) && !asBool(r['Jangan Otomatis'])
  && parseEmails(r['Email Tujuan']).length > 0 && s(r['Draft Subjek']) && s(r['Draft Pesan'])
  && !adaPlaceholder(s(r['Draft Subjek']) + ' ' + s(r['Draft Pesan']), [])
  && (gagal[s(r.ID)] || 0) < maksGagal
  && (!wajibSetuju || asBool(r.Disetujui))).sort(urutAntrean);
if (!kandidat.length) return [];

const r = kandidat[0];
const a = hmeAnggota($('Baca Anggota').all()).get(r.PIC);
const tujuan = parseEmails(r['Email Tujuan'])[0];
return [{ json: {
  ID: s(r.ID),
  'Status Otomasi': 'Mengirim',
  _to: TEST ? parseEmails(cfg.str('TEST_EMAIL'))[0] : tujuan,
  _tujuanAsli: tujuan,
  _subject: (TEST ? '[TEST] ' : '') + s(r['Draft Subjek']),
  _body: (TEST ? `[TEST: email asli akan dikirim ke ${tujuan}]\n\n` : '') + String(r['Draft Pesan']).trim(),
  _sender: `${a ? a.namaLengkap : s(r.PIC)} – HME ITB`,
  _company: s(r.Company),
  _label: labelTim(r.Tim),
  _test: TEST,
  _setMulai: setMulai,
  _info: `minggu ke-${minggu}, email ke-${terkirim + 1}/${kuota} hari ini`,
} }];
