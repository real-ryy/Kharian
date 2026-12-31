// Server perantara AI Kharian. Kunci Gemini hanya ada di Render (GEMINI_API_KEY),
// tidak pernah ikut ke aplikasi.
const http = require('http');

const PORT = process.env.PORT || 8787;
const KUNCI = process.env.GEMINI_API_KEY || '';
const ASAL_DIIZINKAN = [
  'https://localhost',
  'capacitor://localhost',
  'http://localhost',
  'https://realryy.my.id'
];
// Dicoba berurutan sampai ada yang menjawab. Pastikan nama model sesuai dokumentasi Google AI Studio.
const MODEL = ['gemini-3.8-flash', 'gemini-3.5-flash', 'gemini-3.5-flash-lite'];

const DUA_PULUH_EMPAT_JAM = 24 * 60 * 60 * 1000;
const BATAS_PERANGKAT = 10;    // permintaan per perangkat dalam 24 jam
const BATAS_TOTAL = 500;       // total permintaan seluruh aplikasi dalam 24 jam
const MAKS_BODI = 100000;      // ukuran maksimum body, dalam byte
const BATAS_MODEL_MS = 25000;  // batas waktu untuk setiap model (3 x 25s muat dalam batas klien 120s)

const SISTEM_SARAN = `Anda pendamping evaluasi kegiatan harian dalam Bahasa Indonesia.
Beri saran singkat, hangat, dan konkret berdasarkan daftar kegiatan hari ini.
Jika pengguna bertanya atau memberi tahu sesuatu, tanggapi itu. Jangan menghakimi.
Jawab dalam teks biasa tanpa markdown.`;
const SISTEM_LAPORAN = 'Tulis laporan singkat dalam Bahasa Indonesia, teks biasa tanpa markdown: ringkasan, hal yang sudah baik, dan dua saran.';

// Penghitung permintaan disimpan di memori. Reset setiap kali server tidur atau dimulai ulang.
const catatan = new Map();

function jumlah(kunci) {
  const kini = Date.now();
  const arr = (catatan.get(kunci) || []).filter(t => kini - t < DUA_PULUH_EMPAT_JAM);
  if (arr.length) catatan.set(kunci, arr);
  else catatan.delete(kunci);
  return arr.length;
}

function catat(kunci) {
  const arr = catatan.get(kunci) || [];
  arr.push(Date.now());
  catatan.set(kunci, arr);
}

// Bersihkan kunci yang sudah kosong setiap jam supaya memori tidak membengkak.
setInterval(() => { for (const k of [...catatan.keys()]) jumlah(k); }, 60 * 60 * 1000).unref();

const bersih = (v, panjang) => String(v ?? '').slice(0, panjang);

function galatPengguna(pesan) {
  const e = new Error(pesan);
  e.untukPengguna = true;
  return e;
}

function kirimJson(res, kode, data) {
  if (res.headersSent || res.writableEnded) return;
  res.writeHead(kode, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(data));
}

function daftarKegiatan(kegiatan, denganTanggal) {
  return kegiatan.map(k =>
    `- ${denganTanggal ? k.tanggal + ' ' : ''}${k.jam} sampai ${k.selesai}: ${k.nama}${k.info ? ` (${k.info})` : ''}`
  ).join('\n');
}

// Giliran dengan peran yang sama yang berurutan digabung, supaya susunan user dan model tetap rapi.
function susunGiliran(kegiatan, percakapan) {
  const giliran = [];
  const tambah = (peran, teks) => {
    const akhir = giliran[giliran.length - 1];
    if (akhir && akhir.role === peran) akhir.parts[0].text += '\n\n' + teks;
    else giliran.push({ role: peran, parts: [{ text: teks }] });
  };
  tambah('user', 'Kegiatan hari ini:\n' + kegiatan);
  percakapan.forEach(m => tambah(m.peran === 'ai' ? 'model' : 'user', m.teks));
  return giliran;
}

// Model berikutnya dicoba kalau namanya tidak ada (404), kuota habis (429), server sibuk (5xx), atau terlalu lama.
async function tanyaGemini(sistem, contents) {
  let pesan = 'Layanan AI sedang bermasalah. Coba lagi nanti.';
  for (const model of MODEL) {
    const ctrl = new AbortController();
    const batas = setTimeout(() => ctrl.abort(), BATAS_MODEL_MS);
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': KUNCI },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: sistem }] }, contents }),
        signal: ctrl.signal
      });
      const j = (await r.json().catch(() => ({}))) || {};
      const teks = (j.candidates?.[0]?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join('').trim();
      if (r.ok && teks) return teks;
      console.error('Gemini', model, r.status, j.error?.message || 'tanpa teks');
      pesan = r.status === 429
        ? 'Kuota AI gratis sudah habis untuk sekarang. Coba lagi nanti.'
        : 'Layanan AI sedang bermasalah. Coba lagi nanti.';
      if (![404, 429].includes(r.status) && r.status < 500) break;
    } catch (e) {
      console.error('Gemini', model, e.name === 'AbortError' ? 'melewati batas waktu' : e.message);
      pesan = e.name === 'AbortError' ? 'AI terlalu lama menjawab. Coba lagi.' : 'Layanan AI sedang bermasalah. Coba lagi nanti.';
    } finally {
      clearTimeout(batas);
    }
  }
  throw galatPengguna(pesan);
}

http.createServer((req, res) => {
  req.on('error', () => {});
  res.on('error', () => {});
  const asal = req.headers.origin || '';
  if (ASAL_DIIZINKAN.includes(asal)) {
    res.setHeader('Access-Control-Allow-Origin', asal);
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  }
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  if (req.method === 'HEAD' && req.url === '/') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(); }
  if (req.method === 'GET' && req.url === '/') return kirimJson(res, 200, { status: 'ok' });
  if (req.method !== 'POST' || req.url !== '/kharian-ai') { res.writeHead(404); return res.end(); }

  const bagian = [];
  let panjang = 0;
  let terlaluBesar = false;
  req.on('data', b => {
    if (terlaluBesar) return;
    panjang += b.length;
    if (panjang > MAKS_BODI) {
      terlaluBesar = true;
      kirimJson(res, 413, { galat: 'Permintaan terlalu besar.' });
      req.destroy();
      return;
    }
    bagian.push(b);
  });
  req.on('end', async () => {
    if (terlaluBesar) return;
    let data;
    try {
      data = JSON.parse(Buffer.concat(bagian).toString('utf8'));
    } catch (e) {
      return kirimJson(res, 400, { galat: 'Permintaan tidak valid.' });
    }
    try {
      const { deviceId, jenis, kegiatan, percakapan } = data || {};
      if (!/^[A-Za-z0-9-]{8,128}$/.test(deviceId || ''))
        return kirimJson(res, 400, { galat: 'ID perangkat tidak valid.' });
      if (!['saran', 'laporan'].includes(jenis))
        return kirimJson(res, 400, { galat: 'Jenis permintaan tidak dikenal.' });
      if (!Array.isArray(kegiatan) || kegiatan.length === 0)
        return kirimJson(res, 400, { galat: 'Tidak ada kegiatan.' });
      if (!KUNCI) {
        console.error('GEMINI_API_KEY belum diatur di Render.');
        return kirimJson(res, 503, { galat: 'Layanan AI sedang bermasalah. Coba lagi nanti.' });
      }
      if (jumlah('total') >= BATAS_TOTAL)
        return kirimJson(res, 429, { galat: 'Layanan AI sedang penuh hari ini. Coba lagi besok.' });
      if (jumlah('perangkat:' + deviceId) >= BATAS_PERANGKAT)
        return kirimJson(res, 429, { galat: 'Batas 10 permintaan dalam 24 jam untuk perangkat ini sudah habis.' });

      // Dicatat sebelum memanggil AI supaya permintaan yang gagal tetap dihitung.
      catat('total');
      catat('perangkat:' + deviceId);

      const daftar = kegiatan.slice(-200).map(k => ({
        tanggal: bersih(k?.tanggal, 10), jam: bersih(k?.jam, 5), selesai: bersih(k?.selesai, 5),
        nama: bersih(k?.nama, 200), info: bersih(k?.info, 500)
      }));

      let teks;
      if (jenis === 'laporan') {
        teks = await tanyaGemini(SISTEM_LAPORAN, [{
          role: 'user', parts: [{ text: 'Kegiatan saya 7 hari terakhir:\n' + daftarKegiatan(daftar, true) }]
        }]);
      } else {
        const riwayat = (Array.isArray(percakapan) ? percakapan : []).slice(-30)
          .map(m => ({ peran: m?.peran === 'ai' ? 'ai' : 'user', teks: bersih(m?.teks, 1000) }))
          .filter(m => m.teks);
        teks = await tanyaGemini(SISTEM_SARAN, susunGiliran(daftarKegiatan(daftar, false), riwayat));
      }
      kirimJson(res, 200, { teks });
    } catch (e) {
      if (e.untukPengguna) return kirimJson(res, 503, { galat: e.message });
      console.error(e);
      kirimJson(res, 500, { galat: 'Terjadi kesalahan di server. Coba lagi nanti.' });
    }
  });
}).listen(PORT, () => console.log('Server AI Kharian di port ' + PORT + (KUNCI ? '' : ' (GEMINI_API_KEY belum diatur)')));
