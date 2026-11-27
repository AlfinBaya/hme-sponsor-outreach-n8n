// Error handler — rangkum error workflow lain dan kirim ke Kadiv
const e = $('Error Trigger').first().json || {};
let to = '';
try { to = hmeConfig($('Baca Config').all()).str('EMAIL_KADIV'); } catch (x) { to = ''; }
if (!to) { try { to = s($env.HME_EMAIL_KADIV); } catch (x) { to = ''; } }
const wf = e.workflow || {};
const ex = e.execution || {};
const err = ex.error || (e.trigger && e.trigger.error) || {};
const pesan = s(err.message) || 'Tidak ada pesan error';
const html = emailHtml(`Error di workflow ${s(wf.name) || '-'}`,
  tabel([], [
    ['Workflow', esc(wf.name)],
    ['Node terakhir', esc(ex.lastNodeExecuted)],
    ['Waktu', esc(hmeTimestamp())],
    ['Pesan', `<b>${esc(pesan)}</b>`],
    ['Eksekusi', ex.url ? `<a href="${esc(ex.url)}">${esc(ex.id)}</a>` : esc(ex.id)],
  ])
  + `<pre style="white-space:pre-wrap;font-size:11px;color:#555">${esc(s(err.stack).slice(0, 1500))}</pre>`
  + '<p>Jika error terus berulang, set PAUSE = TRUE di sheet Config sambil diperbaiki.</p>');
return [{ json: {
  to, subject: `[n8n HME] Error: ${s(wf.name) || 'workflow'}`, html,
  _log: logItem('ERR', null, 'Error workflow', `${s(wf.name)} @ ${s(ex.lastNodeExecuted)}: ${pesan}`, false),
} }];
