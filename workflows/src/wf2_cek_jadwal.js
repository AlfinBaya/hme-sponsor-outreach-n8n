// WF2 — cek kill switch, hari & jam kirim, dan jeda acak sejak email terakhir (state di static data)
const cfg = hmeConfig($input.all());
if (cfg.bool('PAUSE')) return [];
const now = hmeNow();
if (now.weekday > 5) return [];
const [mulai, selesai] = parseJam(cfg.str('JAM_KIRIM', '09:00-15:00'));
const menit = now.hour * 60 + now.minute;
if (menit < mulai || menit >= selesai) return [];
const st = $getWorkflowStaticData('global');
if (st.nextAllowedAt && now.toMillis() < st.nextAllowedAt) return [];
return [{ json: { lanjut: true } }];
