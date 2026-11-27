// WF9 — cek lingkungan n8n untuk workflow HME (jalankan manual kapan saja)
const hasil = {};
const secret = linkSecret();
hasil.waktu_wib = hmeTimestamp();
hasil.secret_link = secret ? `ada (${secret.length} karakter)` : 'KOSONG: isi HME_LINK_SECRET di .env lalu docker compose up -d';
hasil.contoh_token_HME_0001 = secret ? hmacToken('HME-0001', secret) : '-';
let webhook = '';
try { webhook = s($env.WEBHOOK_URL); } catch (e) { webhook = 'tidak bisa dibaca (N8N_BLOCK_ENV_ACCESS_IN_NODE?)'; }
hasil.webhook_url = webhook;
hasil.contoh_link_pelacak = secret ? waTrackerLink(webhook || 'http://localhost:5678/', 'HME-0001', secret) : '-';
const k = parseKontak('0813-1655-6603 (Pak Budi – Direktur)');
hasil.parse_kontak = `${k.mobiles[0]} / ${k.nama}`;
hasil.sapaan = makeSapaan(k.nama, 'PT Contoh');
let st = null;
try { st = $getWorkflowStaticData('global'); } catch (e) { st = null; }
hasil.static_data = st && typeof st === 'object' ? 'tersedia' : 'TIDAK tersedia';
hasil.status = secret && st ? 'OK' : 'PERLU DICEK';
return [{ json: hasil }];
