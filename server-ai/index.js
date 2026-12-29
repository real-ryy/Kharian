// Server perantara untuk tab AI Kharian. Jalankan dengan: ANTHROPIC_API_KEY=... node index.js
const http = require('http');

const PORT = process.env.PORT || 8787;
const ASAL_DIIZINKAN = ['https://localhost', 'capacitor://localhost', 'http://localhost'];

const SISTEM = `Anda pendamping evaluasi kegiatan harian dalam Bahasa Indonesia.
Beri saran singkat, hangat, dan konkret berdasarkan daftar kegiatan hari ini.
Jangan menghakimi. Jika pengguna membalas, tanggapi balasannya.`;

http.createServer(async (req, res) => {
  const asal = req.headers.origin || '';
  if (ASAL_DIIZINKAN.includes(asal)) {
    res.setHeader('Access-Control-Allow-Origin', asal);
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  }
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  if (req.method !== 'POST' || req.url !== '/kharian-ai') { res.writeHead(404); return res.end(); }

  let tubuh = '';
  req.on('data', b => { tubuh += b; if (tubuh.length > 100000) req.destroy(); });
  req.on('end', async () => {
    try {
      const { kegiatan, percakapan } = JSON.parse(tubuh);
      const daftar = kegiatan.map(k => `- ${k.nama} (${k.jam} sampai ${k.selesai})`).join('\n');
      const pesan = [{ role: 'user', content: `Kegiatan hari ini:\n${daftar}` }];
      (percakapan || []).forEach(m => pesan.push({ role: m.peran === 'ai' ? 'assistant' : 'user', content: m.teks }));

      const r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': process.env.ANTHROPIC_API_KEY,
          'anthropic-version': '2023-06-01'
        },
        body: JSON.stringify({ model: 'claude-sonnet-4-6', max_tokens: 600, system: SISTEM, messages: pesan })
      });
      const j = await r.json();
      const saran = (j.content || []).map(b => b.text || '').join('').trim();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ saran }));
    } catch (e) {
      res.writeHead(500); res.end();
    }
  });
}).listen(PORT, () => console.log('Server AI Kharian di port ' + PORT));
