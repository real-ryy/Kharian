// Endpoint serverless Vercel untuk AI Kharian.
// Kunci Gemini disimpan di Environment Variables Vercel (GEMINI_API_KEY),
// tidak pernah ditaruh di kode aplikasi atau GitHub.
const ASAL_DIIZINKAN = [
  'https://localhost',
  'capacitor://localhost',
  'http://localhost',
  'https://realryy.my.id'
];
// Dicoba berurutan sampai ada yang menjawab.
const MODEL = ['gemini-3.8-flash', 'gemini-3.5-flash', 'gemini-3.5-flash-lite'];

const DUA_PULUH_EMPAT_JAM = 24 * 60 * 60 * 1000;
const BATAS_PERANGKAT = 10;    // batas per perangkat per instance hangat (24 jam)
const BATAS_TOTAL = 500;       // batas total per instance hangat (24 jam)
const MAKS_BODI = 100000;      // ukuran maksimum body, dalam byte
const BATAS_MODEL_MS = 25000;  // batas waktu per model (3 x 25s muat dalam batas klien 120s)

const SISTEM_SARAN = `Anda pendamping evaluasi kegiatan harian dalam Bahasa Indonesia.
Beri saran singkat, hangat, dan konkret berdasarkan daftar kegiatan hari ini.
Jika pengguna bertanya atau memberi tahu sesuatu, tanggapi itu. Jangan menghakimi.
Jawab dalam teks biasa tanpa markdown.`;
const SISTEM_LAPORAN = 'Tulis laporan singkat dalam Bahasa Indonesia, teks biasa tanpa markdown: ringkasan, hal yang sudah baik, dan dua saran.';

// Di serverless, memori bisa reset saat fungsi tidur atau jalan di instance berbeda.
// Ini tetap dipakai sebagai pembatas dasar saat instance sedang hangat.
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

// Giliran dengan peran yang sama yang berurutan digabung agar urutan user/model rapi.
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

async function bacaBody(req) {
  let body;
  try {
    body = req.body;
  } catch (e) {
    return { invalid: true };
  }
  if (body !== undefined) {
    try {
      if (typeof body === 'string') {
        if (Buffer.byteLength(body, 'utf8') > MAKS_BODI) return { terlaluBesar: true };
        return { data: JSON.parse(body) };
      }
      if (Buffer.isBuffer(body)) {
        if (body.length > MAKS_BODI) return { terlaluBesar: true };
        return { data: JSON.parse(body.toString('utf8')) };
      }
      if (typeof body === 'object' && body !== null) {
        if (Buffer.byteLength(JSON.stringify(body), 'utf8') > MAKS_BODI) return { terlaluBesar: true };
        return { data: body };
      }
    } catch (e) {
      return { invalid: true };
    }
  }
  const bagian = [];
  let panjang = 0;
  for await (const b of req) {
    panjang += b.length;
    if (panjang > MAKS_BODI) return { terlaluBesar: true };
    bagian.push(b);
  }
  try {
    return { data: JSON.parse(Buffer.concat(bagian).toString('utf8')) };
  } catch (e) {
    return { invalid: true };
  }
}

async function tanyaGemini(kunci, sistem, contents) {
  let pesan = 'Layanan AI sedang bermasalah. Coba lagi nanti.';
  for (const model of MODEL) {
    const ctrl = new AbortController();
    const batas = setTimeout(() => ctrl.abort(), BATAS_MODEL_MS);
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': kunci },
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

module.exports = async (req, res) => {
  const asal = req.headers.origin || '';
  if (ASAL_DIIZINKAN.includes(asal)) {
    res.setHeader('Access-Control-Allow-Origin', asal);
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Vary', 'Origin');
  }

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    return res.end();
  }
  if (req.method === 'HEAD') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end();
  }
  if (req.method === 'GET') {
    return kirimJson(res, 200, { status: 'ok' });
  }
  if (req.method !== 'POST') {
    return kirimJson(res, 405, { galat: 'Metode tidak diizinkan.' });
  }

  const hasilBody = await bacaBody(req);
  if (hasilBody.terlaluBesar) return kirimJson(res, 413, { galat: 'Permintaan terlalu besar.' });
  if (hasilBody.invalid || !hasilBody.data) return kirimJson(res, 400, { galat: 'Permintaan tidak valid.' });

  try {
    const kunci = process.env.GEMINI_API_KEY || '';
    const { deviceId, jenis, kegiatan, percakapan } = hasilBody.data || {};
    if (!/^[A-Za-z0-9-]{8,128}$/.test(deviceId || ''))
      return kirimJson(res, 400, { galat: 'ID perangkat tidak valid.' });
    if (!['saran', 'laporan'].includes(jenis))
      return kirimJson(res, 400, { galat: 'Jenis permintaan tidak dikenal.' });
    if (!Array.isArray(kegiatan) || kegiatan.length === 0)
      return kirimJson(res, 400, { galat: 'Tidak ada kegiatan.' });
    if (!kunci) {
      console.error('GEMINI_API_KEY belum diatur di Vercel.');
      return kirimJson(res, 503, { galat: 'Layanan AI sedang bermasalah. Coba lagi nanti.' });
    }
    if (jumlah('total') >= BATAS_TOTAL)
      return kirimJson(res, 429, { galat: 'Layanan AI sedang penuh hari ini. Coba lagi besok.' });
    if (jumlah('perangkat:' + deviceId) >= BATAS_PERANGKAT)
      return kirimJson(res, 429, { galat: 'Batas 10 permintaan dalam 24 jam untuk perangkat ini sudah habis.' });

    catat('total');
    catat('perangkat:' + deviceId);

    const daftar = kegiatan.slice(-200).map(k => ({
      tanggal: bersih(k?.tanggal, 10),
      jam: bersih(k?.jam, 5),
      selesai: bersih(k?.selesai, 5),
      nama: bersih(k?.nama, 200),
      info: bersih(k?.info, 500)
    }));

    let teks;
    if (jenis === 'laporan') {
      teks = await tanyaGemini(kunci, SISTEM_LAPORAN, [{
        role: 'user',
        parts: [{ text: 'Kegiatan saya 7 hari terakhir:\n' + daftarKegiatan(daftar, true) }]
      }]);
    } else {
      const riwayat = (Array.isArray(percakapan) ? percakapan : []).slice(-30)
        .map(m => ({ peran: m?.peran === 'ai' ? 'ai' : 'user', teks: bersih(m?.teks, 1000) }))
        .filter(m => m.teks);
      teks = await tanyaGemini(kunci, SISTEM_SARAN, susunGiliran(daftarKegiatan(daftar, false), riwayat));
    }
    return kirimJson(res, 200, { teks });
  } catch (e) {
    if (e.untukPengguna) return kirimJson(res, 503, { galat: e.message });
    console.error(e);
    return kirimJson(res, 500, { galat: 'Terjadi kesalahan di server. Coba lagi nanti.' });
  }
};
