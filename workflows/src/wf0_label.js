// WF0 — label Gmail yang dipakai WF2/WF4; hanya yang belum ada yang dibuat
const ada = new Set(jsonOf($('Ambil Label').all()).map((l) => s(l.name).toLowerCase()));
const perlu = ['Sponsor', 'Sponsor/Tim 1', 'Sponsor/Tim 2', 'Sponsor/Tim 3', 'Sponsor/Tim 4', 'Sponsor/Tim 5', 'Sponsor/Tim 6', 'Sponsor/Tanpa Tim', 'Sponsor/Belum Terpetakan'];
return perlu.filter((n) => !ada.has(n.toLowerCase())).map((name) => ({ json: { name } }));
