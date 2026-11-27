// WF3 — catat klik pertama lalu arahkan ke wa.me dengan pesan terisi
const halaman = (judul, isi) => `<!doctype html><html lang="id"><head><meta charset="utf-8">`
  + `<meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(judul)}</title></head>`
  + `<body style="font-family:system-ui,Arial,sans-serif;max-width:480px;margin:48px auto;padding:0 16px;color:#222">`
  + `<h2>${esc(judul)}</h2><p>${isi}</p><p style="color:#888;font-size:13px">Sponsorship HME ITB</p></body></html>`;

const cfg = hmeConfig($('Baca Config').all());
const id = $('Validasi Token').first().json.id;
if (cfg.bool('PAUSE')) {
  return [{ json: { _resp: 'html', code: 503, html: halaman('Sistem sedang dijeda', 'Otomasi sponsorship HME sedang dihentikan sementara oleh Kadiv. Coba lagi nanti atau hubungi Kadiv.') } }];
}
const row = $('Cari Baris').all().map((i) => i.json).find((r) => s(r.ID).toUpperCase() === id);
if (!row) return [{ json: { _resp: 'html', code: 404, html: halaman('Data tidak ditemukan', `Baris ${esc(id)} tidak ada di sheet Database.`) } }];

const TEST = cfg.bool('TEST_MODE', true);
const nomor = TEST ? normalizeMobile(cfg.str('TEST_WA')) : normalizeMobile(row['Nomor WA']);
if (!nomor) {
  return [{ json: { _resp: 'html', code: 422, html: halaman('Nomor WA belum ada', `${esc(row.Company)} belum punya Nomor WA yang valid${TEST ? ' (atau TEST_WA di Config kosong)' : ''}.`) } }];
}
const text = renderTemplate(row['Draft Pesan'], { waktu: waktuSapa(hmeNow()) });
const sudah = asBool(row['Sudah dihubungi?']);
const out = { _resp: 'redirect', url: waDirectLink(nomor, text), _catat: !sudah, ID: s(row.ID) };
if (!sudah) {
  out['Sudah dihubungi?'] = true;
  out['Tgl Dihubungi'] = hmeToday();
  out['Status Otomasi'] = 'Terkirim';
}
out._log = logItem('WF3', row, sudah ? 'Klik WA (ulang)' : 'Klik WA', `${TEST ? 'uji ke ' : 'ke '}${nomor}${sudah ? '; tidak mengubah data' : ''}`, TEST);
return [{ json: out }];
