// WF3 — validasi token link pelacak: t = 16 karakter pertama HMAC-SHA256(ID, HME_LINK_SECRET)
const q = ($input.first().json || {}).query || {};
const id = s(q.id).toUpperCase();
const t = s(q.t).toLowerCase();
const secret = linkSecret();
const ok = !!(id && t && secret && /^HME-\d+$/.test(id) && hmacToken(id, secret) === t);
return [{ json: { ok, id } }];
