// WF2 — gagal kirim: lepas kunci (kembali Draft siap) dan catat; maks MAKS_GAGAL_PER_HARI percobaan/baris/hari
const src = $('Pilih Antrean').first().json;
const err = $input.first().json || {};
let msg = '';
if (err.error) msg = typeof err.error === 'string' ? err.error : s(err.error.message) || JSON.stringify(err.error);
if (!msg) msg = s(err.message) || JSON.stringify(err).slice(0, 300);
return [
  { json: { _op: 'upd', ID: src.ID, 'Status Otomasi': 'Draft siap' } },
  { json: logItem('WF2', { ID: src.ID, Company: src._company }, 'Gagal kirim', msg, src._test) },
];
