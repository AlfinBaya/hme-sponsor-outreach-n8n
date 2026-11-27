// WF1 — sisipkan kalimat personal hasil OpenRouter ke draft (gagal = kalimat dikosongkan)
const cfg = hmeConfig($('Baca Config').all());
const secret = linkSecret();
const items = $input.all();
const out = [];
for (let i = 0; i < items.length; i++) {
  const orig = $('Perlu AI?').itemMatching(i).json;
  const res = items[i].json || {};
  let kal = '';
  try { kal = s(res.choices[0].message.content); } catch (e) { kal = ''; }
  kal = kal.replace(/^["'“”\s]+|["'“”\s]+$/g, '').replace(/\s+/g, ' ');
  const kalimat = kal.match(/[^.!?]+[.!?]+/g) || (kal ? [kal] : []);
  kal = kalimat.slice(0, 2).join(' ').trim().slice(0, 400);
  const item = { ...orig };
  const ai = item._ai || {};
  delete item._ai;
  item['Draft Pesan'] = renderTemplate(orig['Draft Pesan'], { kalimat_personal: kal });
  if (ai.kanal === 'WA') item['Link WA'] = linkWA(cfg, { ID: orig.ID, 'Nomor WA': ai.nomor, 'Draft Pesan': item['Draft Pesan'] }, secret, hmeNow());
  out.push({ json: item });
}
return out;
