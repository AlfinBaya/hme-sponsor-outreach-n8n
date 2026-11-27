// WF8 — satu baris Log setelah semua berkas ditulis
const first = $('Susun Catatan').first();
const ringkas = (first && first.json && first.json._ringkas) || `${$('Susun Catatan').all().length} berkas`;
return [{ json: logItem('WF8', null, 'Sinkron Obsidian', ringkas, false) }];
