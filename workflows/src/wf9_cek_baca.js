// WF9 — pastikan catatan uji bisa dibaca kembali (jalur baca WF8: glob → teks + metadata berkas)
const it = $input.first() || { json: {} };
const teks = String((it.json && it.json.teks) || '');
const b = (it.binary && it.binary.data) || {};
const ok = teks.includes('# Tes koneksi n8n');
return [{ json: {
  baca_vault: ok ? 'OK' : 'GAGAL: catatan uji tidak terbaca (cek mount OBSIDIAN_VAULT & N8N_RESTRICT_FILE_ACCESS_TO)',
  nama_berkas: b.fileName || '(metadata tidak tersedia)',
  folder: b.directory || '(metadata tidak tersedia)',
  panjang: teks.length,
} }];
