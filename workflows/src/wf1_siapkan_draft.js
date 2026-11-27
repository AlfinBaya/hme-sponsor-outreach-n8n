// WF1 — Siapkan Draft (PRD §7 WF1, aturan §6)
// Keluaran: item dengan _op = 'row' (baris tanpa ID, update by row_number), 'id' (update by ID),
// 'cfg' (reset flag Config), 'log' (sheet Log). Item dengan _ai lewat cabang OpenRouter dulu.
const cfg = hmeConfig($('Baca Config').all());
if (cfg.bool('PAUSE')) return [];

const rows = $('Baca Database').all().map((i) => i.json);
const tpls = hmeTemplates($('Baca Template').all());
const ang = hmeAnggota($('Baca Anggota').all());
const TEST = cfg.bool('TEST_MODE', true);
const now = hmeNow();
const secret = linkSecret();
const aiOn = cfg.bool('AI_PERSONALISASI');
const force = cfg.bool('PAKSA_BUAT_ULANG_DRAFT');
const kanalPrio = cfg.str('KANAL_PRIORITAS', 'WA');
const linkProposal = cfg.str('LINK_PROPOSAL');
const tautan = [
  cfg.str('INSTAGRAM_HME') ? `Instagram: ${cfg.str('INSTAGRAM_HME')}` : '',
  cfg.str('WEBSITE_HME') ? `Website: ${cfg.str('WEBSITE_HME')}` : '',
].filter(Boolean).join(' | ');

const warn = [];
if (!linkProposal) warn.push('LINK_PROPOSAL kosong, draft belum dibuat.');
if (TEST && !normalizeMobile(cfg.str('TEST_WA'))) warn.push('TEST_WA kosong/tidak valid, Link WA dikosongkan selama TEST_MODE.');
if (cfg.str('BASE_URL_PELACAK') && !secret) warn.push('BASE_URL_PELACAK terisi tetapi HME_LINK_SECRET kosong, memakai link wa.me langsung.');

let maxId = 0;
for (const r of rows) { const m = s(r.ID).match(/^HME-(\d+)$/i); if (m) maxId = Math.max(maxId, Number(m[1])); }

const AKTIF = ['Belum disiapkan', 'Draft siap', 'Manual (P1)'];
const stat = { idBaru: 0, turunan: 0, draft: 0, link: 0, status: 0, tanpaKontak: 0, tanpaTemplate: 0, ai: 0 };
const out = [];

for (const r of rows) {
  if (!s(r.Company)) continue;
  const upd = {};
  const set = (k, v) => {
    const same = typeof v === 'boolean' ? asBool(r[k]) === v : s(r[k]) === s(v);
    if (!same) { upd[k] = v; r[k] = v; }
  };
  const logs = [];
  let byRow = false;
  if (!s(r.ID)) { maxId++; r.ID = 'HME-' + String(maxId).padStart(4, '0'); upd.ID = r.ID; byRow = true; stat.idBaru++; }

  // --- kolom turunan (§6.1–6.3), hanya bila kosong
  const n0 = Object.keys(upd).length;
  const k = parseKontak(r['Kontak (Nomor – Nama/Jabatan)']);
  const emails = parseEmails(r.Email);
  const st0 = s(r['Status Otomasi']);
  if (s(r['Nomor WA'])) { const nm = normalizeMobile(r['Nomor WA']); if (nm && nm !== s(r['Nomor WA'])) set('Nomor WA', nm); }
  else if (k.mobiles[0]) set('Nomor WA', k.mobiles[0]);
  if (!s(r['Email Tujuan']) && emails[0] && st0 !== 'Bounce') set('Email Tujuan', emails[0]);
  if (!s(r['Nama Kontak']) && k.nama) set('Nama Kontak', k.nama);
  if (!s(r['Segmen Template'])) set('Segmen Template', decideSegmen(r));
  if (!s(r.Kanal) || s(r.Kanal) === 'Tidak ada kontak') set('Kanal', decideKanal(r['Nomor WA'], r['Email Tujuan'], k.offices, kanalPrio));
  if (Object.keys(upd).length > n0) stat.turunan++;

  // --- sinkron status
  let st = st0 || initialStatus(r);
  const sudah = asBool(r['Sudah dihubungi?']);
  const p1 = isP1(r);
  const skip = asBool(r['Jangan Otomatis']) || isTidakAktif(r);
  if (sudah && (st === 'Belum disiapkan' || st === 'Draft siap')) { st = 'Terkirim'; logs.push('Ditandai sudah dihubungi secara manual'); }
  if (sudah && !asDate(r['Tgl Dihubungi'])) {
    // centang tanpa tanggal: anggap dikirim hari kerja sebelumnya bila WF1 jalan pagi, agar jadwal follow up muncul
    const tgl = now.hour < 12 ? prevWorkday(hmeToday()) : hmeToday();
    set('Tgl Dihubungi', tgl);
    logs.push(`Tgl Dihubungi kosong, diisi ${fmtTgl(tgl)}`);
  }
  else if (!sudah && st === 'Terkirim' && !s(r['Gmail Thread ID'])) { st = p1 ? 'Manual (P1)' : 'Draft siap'; logs.push('Centang "Sudah dihubungi?" dihapus, kembali ke antrean'); }
  if (skip && AKTIF.includes(st)) { st = 'Dilewati'; logs.push(isTidakAktif(r) ? 'Dilewati: Prioritas Tidak aktif' : 'Dilewati: Jangan Otomatis dicentang'); }
  else if (!skip && st === 'Dilewati') { st = p1 ? 'Manual (P1)' : 'Belum disiapkan'; logs.push('Tidak lagi dilewati'); }
  if (p1 && (st === 'Belum disiapkan' || st === 'Draft siap')) st = 'Manual (P1)';
  if (!p1 && st === 'Manual (P1)') st = 'Belum disiapkan';

  // --- draft (§6.4: hanya baris ber-PIC yang belum dihubungi)
  const kanal = s(r.Kanal);
  const eligible = !!s(r.PIC) && !sudah && !skip && AKTIF.includes(st);
  let ai = null;
  if (eligible && kanal === 'Tidak ada kontak') stat.tanpaKontak++;
  if (eligible && kanal !== 'Tidak ada kontak' && linkProposal) {
    const subj = s(r['Draft Subjek']);
    const body = s(r['Draft Pesan']);
    const mismatch = (kanal === 'Email') !== (subj !== '');
    if (force || !body || st === 'Belum disiapkan' || mismatch) {
      const tpl = pickTemplate(tpls, kanal, r['Segmen Template']);
      if (!tpl) stat.tanpaTemplate++;
      else {
        const a = ang.get(r.PIC);
        const vars = {
          sapaan: makeSapaan(r['Nama Kontak'], r.Company),
          sapaan_singkat: makeSapaanSingkat(r['Nama Kontak']),
          nama_kontak: namaKontakBersih(r['Nama Kontak']),
          perusahaan: s(r.Company),
          nama_pengirim: a ? a.namaLengkap : s(r.PIC),
          jabatan_pengirim: a ? a.jabatan : 'Divisi Ekstrakampus',
          link_proposal: linkProposal,
          riwayat: s(r['Riwayat Sponsor HME']),
          tautan_hme: tautan,
        };
        if (!aiOn) vars.kalimat_personal = '';
        set('Draft Subjek', kanal === 'Email' ? renderTemplate(tpl.subjek, vars) : '');
        set('Draft Pesan', renderTemplate(tpl.isi, vars));
        stat.draft++;
        if (aiOn && /\{\{\s*kalimat_personal\s*\}\}/.test(s(r['Draft Pesan']))) {
          ai = {
            kanal, nomor: s(r['Nomor WA']), model: cfg.str('AI_MODEL', 'anthropic/claude-haiku-5.5'),
            messages: [
              { role: 'system', content: 'Kamu membantu mahasiswa HME ITB (Himpunan Mahasiswa Elektroteknik ITB) menulis pesan pengajuan sponsorship. Tulis 1–2 kalimat pembuka dalam Bahasa Indonesia yang sopan dan formal, menjelaskan relevansi kerja sama dengan HME ITB bagi perusahaan. Gunakan HANYA data yang diberikan; jangan menambah klaim faktual baru tentang perusahaan (angka, produk, prestasi, peristiwa). Tanpa salam, tanpa tanda kutip, tanpa emoji. Maksimal 2 kalimat.' },
              { role: 'user', content: `Perusahaan: ${s(r.Company)}\nSektor: ${s(r.Sektor) || '-'}\nRiwayat dukungan ke HME: ${s(r['Riwayat Sponsor HME']) || '-'}\nKontak alumni HME: ${/^ya/i.test(s(r['Alumni HME'])) ? 'ya' : 'tidak'}` },
            ],
          };
          stat.ai++;
        }
      }
    }
    if (s(r['Draft Pesan'])) st = p1 ? 'Manual (P1)' : 'Draft siap';
  }

  // --- link WA (dibuat ulang tiap run agar ikut TEST_MODE / editan draft)
  if (!ai && !sudah && (st === 'Draft siap' || st === 'Manual (P1)')) {
    const link = kanal === 'WA' && s(r['Draft Pesan']) ? linkWA(cfg, r, secret, now) : '';
    if (link !== s(r['Link WA'])) { set('Link WA', link); stat.link++; }
  }
  if (st !== s(r['Status Otomasi'])) { set('Status Otomasi', st); stat.status++; }

  if (Object.keys(upd).length) {
    const item = { _op: byRow ? 'row' : 'id', ID: r.ID, ...upd };
    if (byRow) item.row_number = r.row_number;
    if (ai) item._ai = ai;
    out.push({ json: item });
  }
  for (const l of logs) out.push({ json: logItem('WF1', r, l, '', false) });
}

if (force) out.push({ json: { _op: 'cfg', Key: 'PAKSA_BUAT_ULANG_DRAFT', Value: 'FALSE' } });
const ringkas = `ID baru ${stat.idBaru}; kolom turunan diisi ${stat.turunan}; draft dibuat ${stat.draft}`
  + `${aiOn ? ` (AI ${stat.ai})` : ''}; link WA diperbarui ${stat.link}; status berubah ${stat.status}`
  + `; ber-PIC tanpa kontak ${stat.tanpaKontak}${stat.tanpaTemplate ? `; template tidak ditemukan ${stat.tanpaTemplate}` : ''}`
  + (warn.length ? ' | ' + warn.join(' ') : '');
out.push({ json: logItem('WF1', null, warn.length ? 'Ringkasan (peringatan)' : 'Ringkasan', ringkas, false) });
return out;
