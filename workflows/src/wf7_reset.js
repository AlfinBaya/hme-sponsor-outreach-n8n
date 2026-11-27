// WF7 — kembalikan baris yang tersentuh uji coba ([TEST] di Log) sebelum go-live
const cfg = hmeConfig($('Baca Config').all());
if (!cfg.bool('TEST_MODE', true)) {
  return [{ json: logItem('WF7', null, 'Reset dibatalkan', 'TEST_MODE = FALSE. Reset data uji hanya boleh saat TEST_MODE = TRUE.', false) }];
}
const ids = new Set(jsonOf($('Baca Log').all()).filter((l) => /^\[TEST\]/.test(s(l.Event)) && s(l.ID)).map((l) => s(l.ID)));
const out = [];
for (const r of $('Baca Database').all().map((i) => i.json)) {
  if (!ids.has(s(r.ID))) continue;
  const catatan = s(r.Catatan).split('\n').filter((l) => !/\[TEST\]/.test(l)).join('\n');
  const upd = {
    _op: 'upd', ID: r.ID, 'Sudah dihubungi?': false, 'Tgl Dihubungi': '', 'Gmail Thread ID': '', 'Ada Balasan': false,
    'Tgl Balasan': '', 'Email Tujuan': '', Kanal: '', 'Status Otomasi': isP1(r) ? 'Manual (P1)' : 'Draft siap', Catatan: catatan,
  };
  if (s(r.Hasil) === 'Kontak tidak valid' && catatan !== s(r.Catatan)) upd.Hasil = '';
  out.push({ json: upd });
  out.push({ json: logItem('WF7', r, 'Reset data uji', 'Kanal & Email Tujuan dihitung ulang oleh WF1 berikutnya', false) });
}
if (!out.length) out.push({ json: logItem('WF7', null, 'Reset data uji', 'Tidak ada baris bertanda [TEST] di Log.', false) });
else out.push({ json: logItem('WF7', null, 'Reset data uji', `${ids.size} baris dikembalikan. Jalankan WF1 agar draft & link diperbarui.`, false) });
return out;
