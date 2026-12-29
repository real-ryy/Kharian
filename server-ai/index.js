// Server perantara AI Kharian memakai Gemini (tier gratis).
// Jalankan: set GEMINI_API_KEY=... lalu node index.js
const http = require('http');

const PORT = process.env.PORT || 8787;
const ASAL_DIIZINKAN = ['https://localhost', 'capacitor://localhost', 'http://localhost'];
const MODEL = 'gemini-2.5-flash';

const DUA_PULUH_EMPAT_JAM = 24 * 60 * 60 * 1000;
const BATAS_PERANGKAT = 10;  // permintaan per perangkat dalam 24 jam
const BATAS_TOTAL = 500;     // pengaman: total permintaan seluruh aplikasi dalam 24 jam
const MAKS_BODI = 100000;    // ukuran maksimum body, dalam byte

const SISTEM = `Anda pendamping evaluasi kegiatan harian dalam Bahasa Indonesia.
Beri saran singkat, hangat, dan konkret berdasarkan daftar kegiatan hari ini.
Jika pengguna bertanya atau memberi tahu sesuatu, tanggapi itu. Jangan menghakimi.`;

// Catatan waktu permintaan di memori. Hilang jika server dimulai ulang.
const catatan = new Map();

function jumlah(kunci) {
  const kini = Date.now();
  const arr = (catatan.get(kunci) || []).filter(t => kini - t < DUA_PULUH_EMPAT_JAM);
  catatan.set(kunci, arr);
  return arr.length;
}

function catat(kunci) {
  const arr = catatan.get(kunci) || [];
  arr.push(Date.now());
  catatan.set(kunci, arr);
}

// Bersihkan kunci yang sudah kosong setiap jam supaya memori tidak membengkak.
setInterval(() => { for (const k of [...catatan.keys()]) jumlah(k); }, 60 * 60 * 1000).unref();

function kirim(res, kode, data) {
  res.writeHead(kode, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(data));
}

http.createServer((req, res) => {
  const asal = req.headers.origin || '';
  if (ASAL_DIIZINKAN.includes(asal)) {
    res.setHeader('Access-Control-Allow-Origin', asal);
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  }
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  if (req.method !== 'POST' || req.url !== '/kharian-ai') { res.writeHead(404); return res.end(); }

  let tubuh = '';
  req.on('data', b => {
    tubuh += b;
    if (tubuh.length > MAKS_BODI) { kirim(res, 413, { galat: 'Permintaan terlalu besar.' }); req.destroy(); }
  });
  req.on('end', async () => {
    try {
      const { deviceId, kegiatan, percakapan } = JSON.parse(tubuh);

      if (!/^[A-Za-z0-9-]{8,128}$/.test(deviceId || ''))
        return kirim(res, 400, { galat: 'ID perangkat tidak valid.' });
      if (!Array.isArray(kegiatan) || kegiatan.length === 0)
        return kirim(res, 400, { galat: 'Tidak ada kegiatan.' });

      if (jumlah('total') >= BATAS_TOTAL)
        return kirim(res, 429, { galat: 'Layanan saran sedang penuh hari ini. Coba lagi besok.' });
      if (jumlah('perangkat:' + deviceId) >= BATAS_PERANGKAT)
        return kirim(res, 429, { galat: 'Batas 10 saran dalam 24 jam untuk perangkat ini sudah habis.' });

      // Catat sebelum memanggil AI supaya permintaan yang gagal pun tetap dihitung.
      catat('total'); catat('perangkat:' + deviceId);

      const daftar = kegiatan.map(k => `- ${k.nama} (${k.jam} sampai ${k.selesai})`).join('\n');
      const contents = [{ role: 'user', parts: [{ text: 'Kegiatan hari ini:\n' + daftar }] }];
      (percakapan || []).forEach(m => contents.push({
        role: m.peran === 'ai' ? 'model' : 'user',
        parts: [{ text: String(m.teks).slice(0, 1000) }]
      }));

      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-goog-api-key': process.env.GEMINI_API_KEY
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SISTEM }] },
          contents,
          generationConfig: { maxOutputTokens: 600 }
        })
      });

      if (!r.ok) {
        const detail = await r.text();
        console.error('Gemini', r.status, detail);
        const kuotaHabis = r.status === 429 || /quota|RESOURCE_EXHAUSTED/i.test(detail);
        return kirim(res, 503, {
          galat: kuotaHabis
            ? 'Kuota AI gratis hari ini sudah habis. Coba lagi nanti.'
            : 'Layanan AI sedang bermasalah. Coba lagi nanti.'
        });
      }

      const j = await r.json();
      const saran = ((j.candidates || [])[0]?.content?.parts || []).map(p => p.text || '').join('').trim();
      kirim(res, 200, { saran, sisa: Math.max(0, BATAS_PERANGKAT - jumlah('perangkat:' + deviceId)) });
    } catch (e) {
      console.error(e);
      kirim(res, 500, { galat: 'Terjadi kesalahan di server. Coba lagi nanti.' });
    }
  });
}).listen(PORT, () => console.log('Server AI Kharian di port ' + PORT));
