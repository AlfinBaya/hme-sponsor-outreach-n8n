// ===================== HME LIB (bersama) =====================
// Dibangkitkan dari workflows/src/lib.js oleh scripts/build_workflows.py.
// JANGAN edit di n8n — edit file sumbernya lalu build & import ulang.
const HME_TZ = 'Asia/Jakarta';

function s(v) { return v === null || v === undefined ? '' : String(v).trim(); }
function asBool(v) {
  if (v === true) return true;
  if (v === false || v === null || v === undefined) return false;
  if (typeof v === 'number') return v !== 0;
  const t = String(v).trim().toLowerCase();
  return ['true', 'ya', 'yes', 'y', '1', 'v', 'x', '✓', '✔', 'benar'].includes(t);
}
function hmeNow() { return DateTime.now().setZone(HME_TZ); }
function hmeToday() { return hmeNow().toFormat('yyyy-MM-dd'); }
function hmeTimestamp() { return hmeNow().toFormat('yyyy-MM-dd HH:mm:ss'); }
function serialToISO(n) {
  const ms = Math.round((Number(n) - 25569) * 86400000);
  return DateTime.fromMillis(ms, { zone: 'UTC' }).toFormat('yyyy-MM-dd');
}
// Mengembalikan 'yyyy-MM-dd' atau '' (menerima serial Sheets, ISO, atau dd/mm/yyyy)
function asDate(v) {
  if (v === null || v === undefined || v === '') return '';
  if (typeof v === 'number' && isFinite(v)) return v > 20000 && v < 80000 ? serialToISO(v) : '';
  const t = String(v).trim();
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = t.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  if (/^\d+(\.\d+)?$/.test(t)) return asDate(Number(t));
  return '';
}
function fmtTgl(iso) { return iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : ''; }
function addWorkdays(iso, n) {
  let d = DateTime.fromISO(iso, { zone: 'UTC' });
  let k = 0;
  while (k < n) { d = d.plus({ days: 1 }); if (d.weekday <= 5) k++; }
  return d.toFormat('yyyy-MM-dd');
}
function prevWorkday(iso) {
  let d = DateTime.fromISO(iso, { zone: 'UTC' }).minus({ days: 1 });
  while (d.weekday > 5) d = d.minus({ days: 1 });
  return d.toFormat('yyyy-MM-dd');
}
function daysBetween(a, b) {
  return Math.round(DateTime.fromISO(b, { zone: 'UTC' }).diff(DateTime.fromISO(a, { zone: 'UTC' }), 'days').days);
}
function esc(t) {
  return s(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function jsonOf(items) { return (items || []).map((i) => (i && i.json ? i.json : i || {})); }

// ---------- Config ----------
function hmeConfig(items) {
  const c = {};
  for (const j of jsonOf(items)) { const k = s(j.Key); if (k) c[k] = j.Value === undefined ? '' : j.Value; }
  return {
    raw: c,
    str: (k, d = '') => (s(c[k]) !== '' ? s(c[k]) : d),
    bool: (k, d = false) => (s(c[k]) === '' ? d : asBool(c[k])),
    int: (k, d = 0) => { const n = parseInt(s(c[k]), 10); return isNaN(n) ? d : n; },
  };
}
function parseRange(txt, defA, defB) {
  const m = s(txt).match(/(\d+(?:[.,]\d+)?)\s*-\s*(\d+(?:[.,]\d+)?)/);
  if (!m) return [defA, defB];
  return [parseFloat(m[1].replace(',', '.')), parseFloat(m[2].replace(',', '.'))];
}
function parseJam(txt) { // '09:00-15:00' -> [540, 900] (menit)
  const m = s(txt).match(/(\d{1,2})[:.](\d{2})\s*-\s*(\d{1,2})[:.](\d{2})/);
  if (!m) return [540, 900];
  return [Number(m[1]) * 60 + Number(m[2]), Number(m[3]) * 60 + Number(m[4])];
}
function parseKuota(txt) { // '1:10,2:20' -> [[1,10],[2,20]]
  const out = [];
  for (const part of s(txt).split(/[,;]/)) {
    const m = part.match(/(\d+)\s*:\s*(\d+)/);
    if (m) out.push([Number(m[1]), Number(m[2])]);
  }
  out.sort((a, b) => a[0] - b[0]);
  return out.length ? out : [[1, 10], [2, 20], [3, 30], [4, 40]];
}
function kuotaUntukMinggu(list, week) {
  let q = list[0][1];
  for (const [w, n] of list) if (week >= w) q = n;
  return q;
}

// ---------- Kontak (§6.2) ----------
const RE_NUM_SRC = '[+(]{0,2}[0-9][0-9\\s\\-.()]*[0-9]';
function classifyNumber(raw) {
  const d = s(raw).replace(/[^0-9]/g, '');
  if (d.length < 5) return null;
  let rest;
  if (d.startsWith('62') && d.length >= 10) rest = d.slice(2);
  else if (d.startsWith('0')) rest = d.slice(1);
  else rest = d;
  if (rest.startsWith('0')) rest = rest.slice(1);
  if (/^8[1-9]/.test(rest) && rest.length >= 9 && rest.length <= 12) return { type: 'mobile', value: '62' + rest }; // 0800 = bebas pulsa
  if (d.startsWith('0') && d.length < 9) return null; // potongan nomor (mis. '082122/...')
  if (!d.startsWith('0') && !d.startsWith('62') && d.length === 6) return null; // potongan, bukan hotline 5 digit
  if (d.length > 15) return null;
  return { type: 'office', value: d };
}
// Pisahkan dua nomor yang hanya dipisah spasi ("0811xxx 0812xxx") -> [{text, end}]
function splitMerged(raw) {
  const toks = [];
  const re = /\S+/g;
  let m;
  while ((m = re.exec(raw))) toks.push({ t: m[0], a: m.index, b: m.index + m[0].length });
  const groups = [];
  let cur = null;
  for (const tk of toks) {
    if (cur) {
      const digits = raw.slice(cur.a, cur.b).replace(/[^0-9]/g, '').length;
      if ((digits >= 9 && /^[+(]*(0|62|\+)/.test(tk.t)) || (digits >= 5 && /^[+(]*(08|628)/.test(tk.t))) {
        groups.push(cur); cur = { a: tk.a, b: tk.b }; continue;
      }
      cur.b = tk.b;
    } else cur = { a: tk.a, b: tk.b };
  }
  if (cur) groups.push(cur);
  return groups.map((g) => ({ text: raw.slice(g.a, g.b), end: g.b }));
}
// Pecah nomor yang menempel tanpa pemisah, mis. '02150000789085500008444' -> ['02150000789','085500008444']
function splitGlued(d) {
  const acc = [];
  const dfs = (i) => {
    if (i === d.length) return true;
    if (!(d[i] === '0' || d.startsWith('62', i))) return false;
    for (let len = 13; len >= 9; len--) {
      if (i + len > d.length) continue;
      const nxt = i + len;
      if (nxt < d.length && !(d[nxt] === '0' || d.startsWith('62', nxt))) continue;
      const p = d.slice(i, nxt);
      const c = classifyNumber(p);
      if (!c) continue;
      acc.push(p);
      if (dfs(nxt)) return true;
      acc.pop();
    }
    return false;
  };
  return dfs(0) ? acc : [];
}
function normalizeMobile(raw) {
  const c = classifyNumber(raw);
  return c && c.type === 'mobile' ? c.value : '';
}
function balancedParen(text, start) { // text[start] === '('
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    if (text[i] === '(') depth++;
    else if (text[i] === ')') { depth--; if (depth === 0) return text.slice(start + 1, i); }
  }
  return text.slice(start + 1);
}
const BAD_NAME = /\b(whatsapp|wa|cs|hunting|hotline|call ?cent(er|re)|customer|service|kantor|office|fax|ext|form|hubungi|marketing|admin|humas|cabang|atau|data lama|nomor|telp|telepon|pusat|bagian|divisi|dept|departemen|info|sales|support|plasa|plaza|sekretariat)\b|\.(com|co|id|org|net)\b|https?:|www\./i;
const RE_ANGKATAN = /\b(EL|EP|ET|EB|EI|II|IF|TF|FI|MS|TI|STI|STEI)\s*['’`]?\s*[0-9]{2}(\s*-?\s*an)?\b/gi;
function cleanName(raw) {
  let t = s(raw);
  t = t.split(/\s[–—-]\s|;|,|\s\/\s/)[0];
  t = t.replace(/\([^()]*\)/g, ' ').replace(/[()]/g, ' ');
  t = t.replace(RE_ANGKATAN, ' ');
  t = t.replace(/\b(alumni|nomor|hp|whatsapp)\b.*$/i, '');
  t = t.replace(/\s+atau\s*$/i, '').replace(/^\s*atau\s+/i, '');
  t = t.replace(/[^A-Za-zÀ-ɏ'’.\s\-]/g, ' ').replace(/\s+/g, ' ').trim();
  t = t.replace(/^[\s.\-'’]+|[\s\-'’]+$/g, '');
  if (!/[A-Za-z]{2,}/.test(t) || !/[A-Z]/.test(t)) return ''; // nama selalu berhuruf kapital
  if (BAD_NAME.test(t)) return '';
  if (t.split(' ').length > 6) return '';
  return t;
}
function nameAfter(line, idx) {
  let rest = line.slice(idx);
  // lewati pemisah dan nomor-nomor lain dalam satu kelompok, mis. "0811.., 0812.. (Nama)"
  const skip = new RegExp('^(?:[\\s,)]|ext\\.?\\s*[0-9]+|' + RE_NUM_SRC + ')*', 'i');
  rest = rest.replace(skip, '');
  if (!rest.startsWith('(')) return '';
  return cleanName(balancedParen(rest, 0));
}
function parseKontak(text) {
  const res = { mobiles: [], offices: [], nama: '' };
  for (const line of s(text).split(/\r?\n/)) {
    if (/kontak lain\s*:?\s*$/i.test(line.trim())) continue;
    const re = new RegExp(RE_NUM_SRC, 'g');
    let m;
    while ((m = re.exec(line))) {
      for (const g of splitMerged(m[0])) {
        const digits = g.text.replace(/[^0-9]/g, '');
        const parts = digits.length > 13 ? splitGlued(digits) : [g.text];
        for (const part of parts) {
          const c = classifyNumber(part);
          if (!c) continue;
          if (c.type === 'mobile') {
            if (!res.mobiles.includes(c.value)) {
              res.mobiles.push(c.value);
              if (res.mobiles.length === 1) res.nama = nameAfter(line, m.index + g.end);
            }
          } else if (!res.offices.includes(c.value)) res.offices.push(c.value);
        }
      }
    }
  }
  return res;
}
function parseEmails(text) {
  const out = [];
  const re = /[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/g;
  let m;
  while ((m = re.exec(s(text)))) {
    const e = m[0].toLowerCase().replace(/\.+$/, '');
    if (!out.includes(e)) out.push(e);
  }
  return out;
}

// ---------- Aturan bisnis (§6.1, §6.3) ----------
function decideKanal(nomorWA, emailTujuan, offices, kanalPrioritas) {
  const hp = !!s(nomorWA), em = !!s(emailTujuan);
  if (hp && em) return s(kanalPrioritas).toLowerCase() === 'email' ? 'Email' : 'WA';
  if (hp) return 'WA';
  if (em) return 'Email';
  if (offices && offices.length) return 'Telepon';
  return 'Tidak ada kontak';
}
function decideSegmen(row) {
  if (/^ya/i.test(s(row['Alumni HME']))) return 'alumni';
  if (s(row['Riwayat Sponsor HME'])) return 'mitra_lama';
  return 'umum';
}
function isTidakAktif(row) { return s(row.Prioritas).toLowerCase() === 'tidak aktif'; }
function isP1(row) { return s(row.Prioritas) === '1'; }
function initialStatus(row) {
  if (asBool(row['Jangan Otomatis']) || isTidakAktif(row)) return 'Dilewati';
  if (isP1(row)) return 'Manual (P1)';
  return 'Belum disiapkan';
}
const RE_HONOR = /^(pak|bapak|bpk|bu|ibu|kak|kakak|mba|mbak|mas)\b/i;
function namaKontakBersih(nama) { const n = s(nama); return n === '-' ? '' : n; }
function makeSapaan(nama, perusahaan) {
  const n = namaKontakBersih(nama);
  if (!n) return `Bapak/Ibu tim ${s(perusahaan)}`;
  if (RE_HONOR.test(n)) return n;
  return `Bapak/Ibu ${n}`;
}
function makeSapaanSingkat(nama) {
  const n = namaKontakBersih(nama).toLowerCase();
  if (/^(pak|bapak|bpk)\b/.test(n)) return 'Bapak';
  if (/^(bu|ibu)\b/.test(n)) return 'Ibu';
  if (/^(kak|kakak)\b/.test(n)) return 'Kakak';
  if (/^(mba|mbak)\b/.test(n)) return 'Mbak';
  if (/^mas\b/.test(n)) return 'Mas';
  return 'Bapak/Ibu';
}
function waktuSapa(dt) { const h = dt.hour; return h < 11 ? 'pagi' : h < 15 ? 'siang' : 'sore'; }
function gelombangRank(g) { const t = s(g).toLowerCase(); return t === '1' ? 0 : t === '2' ? 1 : t === 'cadangan' ? 2 : 3; }
function noUrut(row) { const n = parseFloat(s(row.No).replace(/[^0-9.]/g, '')); return isNaN(n) ? 1e9 : n; }
function urutAntrean(a, b) { return gelombangRank(a.Gelombang) - gelombangRank(b.Gelombang) || noUrut(a) - noUrut(b); }
function teamKey(t) { const m = s(t).match(/tim\s*(\d+)/i); return m ? 'tim' + m[1] : s(t).toLowerCase(); }
function timPendek(t) { const m = s(t).match(/tim\s*(\d+)/i); return m ? 'Tim ' + m[1] : s(t) || 'Tanpa Tim'; }
function labelTim(t) { return 'Sponsor/' + timPendek(t); }

// ---------- Template (§5.3, §8) ----------
function hmeTemplates(items) {
  const t = {};
  for (const j of jsonOf(items)) { const k = s(j.Kode).toLowerCase(); if (k) t[k] = { kode: k, subjek: s(j.Subjek), isi: j.Isi === undefined ? '' : String(j.Isi) }; }
  return t;
}
function kanalPrefix(kanal) { const k = s(kanal).toLowerCase(); return k === 'email' ? 'email' : k === 'telepon' ? 'telepon' : 'wa'; }
function pickTemplate(tpls, kanal, segmen) {
  const p = kanalPrefix(kanal);
  return tpls[`${p}_${s(segmen) || 'umum'}`] || tpls[`${p}_umum`] || null;
}
function renderTemplate(text, vars) {
  const lines = String(text || '').replace(/\r\n/g, '\n').split('\n');
  const out = [];
  for (const line of lines) {
    const only = line.trim().match(/^\{\{\s*([a-z_]+)\s*\}\}$/);
    if (only && Object.prototype.hasOwnProperty.call(vars, only[1]) && s(vars[only[1]]) === '') continue;
    out.push(line.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (m, k) => (Object.prototype.hasOwnProperty.call(vars, k) ? String(vars[k] === null || vars[k] === undefined ? '' : vars[k]) : m)));
  }
  return out.join('\n').replace(/[ \t]+\n/g, '\n').replace(/[ \t]+$/g, '').replace(/\n{3,}/g, '\n\n').trim();
}
function adaPlaceholder(text, kecuali) {
  const re = /\{\{\s*([a-z_]+)\s*\}\}/g;
  let m;
  while ((m = re.exec(s(text)))) if (!(kecuali || []).includes(m[1])) return true;
  return false;
}

// ---------- Anggota (§5.2) ----------
function hmeAnggota(items) {
  const byNama = {}, list = [], ketua = {};
  let kadiv = null;
  for (const j of jsonOf(items)) {
    const nama = s(j.Nama);
    if (!nama) continue;
    const a = {
      nama, namaLengkap: s(j['Nama Lengkap']) || nama, peran: s(j.Peran), tim: s(j.Tim),
      jabatan: s(j.Jabatan), email: s(j.Email).toLowerCase(), aktif: s(j.Aktif) === '' ? true : asBool(j.Aktif),
    };
    if (!a.jabatan) a.jabatan = /kadiv/i.test(a.peran) ? 'Kepala Divisi Ekstrakampus' : /staf/i.test(a.peran) ? 'Staf Divisi Ekstrakampus' : 'Divisi Ekstrakampus';
    byNama[nama.toLowerCase()] = a;
    list.push(a);
    if (/staf/i.test(a.peran) && a.tim) ketua[teamKey(a.tim)] = a;
    if (/kadiv/i.test(a.peran)) kadiv = a;
  }
  return { byNama, list, ketua, kadiv, get: (n) => byNama[s(n).toLowerCase()] || null };
}

// ---------- Link WA (WF3) ----------
function hmeUtf8(str) {
  const out = [];
  for (const ch of String(str)) {
    const c = ch.codePointAt(0);
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return out;
}
function hmeSha256(bytes) {
  const K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
  let H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const msg = bytes.slice();
  const bitLen = bytes.length * 8;
  msg.push(0x80);
  while (msg.length % 64 !== 56) msg.push(0);
  const hi = Math.floor(bitLen / 0x100000000), lo = bitLen >>> 0;
  msg.push((hi >>> 24) & 255, (hi >>> 16) & 255, (hi >>> 8) & 255, hi & 255, (lo >>> 24) & 255, (lo >>> 16) & 255, (lo >>> 8) & 255, lo & 255);
  const W = new Array(64);
  for (let i = 0; i < msg.length; i += 64) {
    for (let t = 0; t < 16; t++) W[t] = (msg[i + 4 * t] << 24) | (msg[i + 4 * t + 1] << 16) | (msg[i + 4 * t + 2] << 8) | msg[i + 4 * t + 3];
    for (let t = 16; t < 64; t++) {
      const x = W[t - 15], y = W[t - 2];
      const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
      const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
      W[t] = (W[t - 16] + s0 + W[t - 7] + s1) | 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let t = 0; t < 64; t++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[t] + W[t]) | 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    H = [(H[0] + a) | 0, (H[1] + b) | 0, (H[2] + c) | 0, (H[3] + d) | 0, (H[4] + e) | 0, (H[5] + f) | 0, (H[6] + g) | 0, (H[7] + h) | 0];
  }
  const out = [];
  for (const v of H) out.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255);
  return out;
}
function hmacSha256Hex(key, msg) {
  let k = hmeUtf8(key);
  if (k.length > 64) k = hmeSha256(k);
  while (k.length < 64) k.push(0);
  const inner = hmeSha256(k.map((b) => b ^ 0x36).concat(hmeUtf8(msg)));
  return hmeSha256(k.map((b) => b ^ 0x5c).concat(inner)).map((b) => b.toString(16).padStart(2, '0')).join('');
}
function hmacToken(id, secret) { return hmacSha256Hex(secret, s(id)).slice(0, 16); }
function linkSecret() { try { return s($env.HME_LINK_SECRET); } catch (e) { return ''; } }
function waDirectLink(nomor, text) { return `https://wa.me/${s(nomor)}${text ? '?text=' + encodeURIComponent(text) : ''}`; }
function waTrackerLink(base, id, secret) { return `${s(base).replace(/\/+$/, '')}/webhook/wa?id=${encodeURIComponent(s(id))}&t=${hmacToken(id, secret)}`; }
// Link yang dibagikan ke anggota: pelacak jika BASE_URL_PELACAK + secret ada, selain itu wa.me langsung.
function linkWA(cfg, row, secret, now) {
  const test = cfg.bool('TEST_MODE', true);
  const nomor = test ? normalizeMobile(cfg.str('TEST_WA')) : normalizeMobile(row['Nomor WA']);
  if (!nomor || !s(row.ID)) return '';
  const base = cfg.str('BASE_URL_PELACAK');
  if (base && secret) return waTrackerLink(base, row.ID, secret);
  const text = renderTemplate(row['Draft Pesan'], { waktu: waktuSapa(now || hmeNow()) });
  return waDirectLink(nomor, text);
}
// ---------- HTML email ----------
function fmtRp(n) { const v = Math.round(Number(n) || 0); return 'Rp' + String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
function tabel(head, rows) {
  const th = head.map((h) => `<th style="text-align:left;border-bottom:2px solid #93c47d;padding:4px 8px;white-space:nowrap">${esc(h)}</th>`).join('');
  const tr = rows.map((r) => `<tr>${r.map((c) => `<td style="border-bottom:1px solid #eee;padding:4px 8px;vertical-align:top">${c}</td>`).join('')}</tr>`).join('');
  return `<table style="border-collapse:collapse;font-size:13px;margin:4px 0 12px">${th ? `<tr>${th}</tr>` : ''}${tr}</table>`;
}
function emailHtml(judul, isi) {
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#222;max-width:760px">`
    + `<h2 style="font-size:18px;margin:0 0 12px">${esc(judul)}</h2>${isi}`
    + `<p style="color:#888;font-size:12px;margin-top:24px">Dikirim otomatis oleh n8n Sponsorship HME ITB. Jangan membalas email ini.</p></div>`;
}
function logItem(wf, row, event, detail, test) {
  return { _op: 'log', Timestamp: hmeTimestamp(), Workflow: wf, ID: s(row && row.ID), Company: s(row && row.Company), Event: (test ? '[TEST] ' : '') + event, Detail: s(detail).slice(0, 1000) };
}
// =================== AKHIR HME LIB ===================
