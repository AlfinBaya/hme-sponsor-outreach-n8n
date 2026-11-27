// WF9 — tulis satu catatan uji ke vault Obsidian (memastikan mount & izin folder benar)
const h = $input.first().json;
const content = `---\ntags: [tes]\n---\n# Tes koneksi n8n\n\nDitulis oleh WF9 pada ${h.waktu_wib} WIB. Status lingkungan: **${h.status}**.\n\n`
  + 'Berkas ini boleh dihapus; akan dibuat lagi setiap WF9 dijalankan.\n';
return [{ json: { path: '/home/node/obsidian/Tes Koneksi n8n.md', content } }];
