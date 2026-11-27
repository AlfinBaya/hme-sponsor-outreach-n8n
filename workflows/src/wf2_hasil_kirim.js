// WF2 — email terkirim: catat ke sheet, label, log, dan atur jeda acak berikutnya
const src = $('Pilih Antrean').first().json;
const res = $input.first().json || {};
const cfg = hmeConfig($('Baca Config').all());
const today = hmeToday();
const [jMin, jMax] = parseRange(cfg.str('JEDA_EMAIL_MENIT', '3-8'), 3, 8);
const jeda = jMin + Math.random() * Math.max(0, jMax - jMin);
const st = $getWorkflowStaticData('global');
st.nextAllowedAt = hmeNow().toMillis() + Math.round(jeda * 60000);
const thread = s(res.threadId);
const row = { ID: src.ID, Company: src._company };
const out = [
  { json: { _op: 'upd', ID: src.ID, 'Gmail Thread ID': thread, 'Sudah dihubungi?': true, 'Tgl Dihubungi': today, 'Status Otomasi': 'Terkirim' } },
  { json: logItem('WF2', row, 'Terkirim', `ke ${src._to}${src._test ? ` (asli: ${src._tujuanAsli})` : ''}; thread ${thread}; ${src._info}; jeda berikutnya ${jeda.toFixed(1)} menit`, src._test) },
];
if (thread) out.push({ json: { _op: 'label', threadId: thread, labelName: src._label } });
if (src._setMulai) out.push({ json: { _op: 'cfg', Key: 'TANGGAL_MULAI_EMAIL', Value: today } });
return out;
