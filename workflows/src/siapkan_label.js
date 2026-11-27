// Cocokkan nama label Gmail -> ID (label dibuat sekali lewat WF0). Label yang belum ada dilewati.
const labels = {};
for (const l of jsonOf($('Ambil Label').all())) labels[s(l.name).toLowerCase()] = s(l.id);
const out = [];
const sudah = new Set();
for (const j of jsonOf(__LABEL_SOURCE__)) {
  if (j._op !== 'label' || !j.threadId) continue;
  const id = labels[s(j.labelName).toLowerCase()];
  const key = j.threadId + '|' + id;
  if (!id || sudah.has(key)) continue;
  sudah.add(key);
  out.push({ json: { threadId: j.threadId, labelIds: [id] } });
}
return out;
