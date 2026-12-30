// Laporan AI memakai Gemini paket gratis. Kunci API disimpan di HP, bukan di repo.
(() => {
  const KUNCI_AI = 'kharian-kunci-ai', LAPORAN = 'kharian-laporan-ai';
  const MODEL = ['gemini-flash-latest', 'gemini-flash-lite-latest'];
  const isian = $('kunciAI'), tombol = $('buatLaporan'), kotak = $('laporanAI');
  const aturIsian = () => { isian.parentElement.hidden = !!localStorage.getItem(KUNCI_AI); };
  aturIsian();
  kotak.textContent = localStorage.getItem(LAPORAN) || 'Belum ada laporan.';

  // Kalau model utama penuh atau kena batas, coba model yang lebih ringan.
  async function tanya(kunci, perintah) {
    let galat = '';
    for (const model of MODEL) {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': kunci },
        body: JSON.stringify({ contents: [{ parts: [{ text: perintah }] }] })
      });
      const j = await r.json();
      if (r.ok) return j.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || 'AI tidak memberi jawaban. Coba lagi.';
      galat = j.error?.message || `Kode ${r.status}`;
      if (![404, 429, 500, 503].includes(r.status)) break;
    }
    throw new Error(galat);
  }

  tombol.onclick = async () => {
    const kunci = localStorage.getItem(KUNCI_AI) || isian.value.trim();
    if (!kunci) { kotak.textContent = 'Tempel dulu kunci API Gemini.'; return; }
    const kini = Date.now();
    const daftar = data.filter(c => c.akhir && c.akhir <= kini && c.akhir >= kini - 7 * 86400000)
      .sort((a, b) => mulaiMs(a) - mulaiMs(b))
      .map(c => `- ${c.tanggal} ${c.jam} sampai ${jamDari(c.akhir)}: ${c.nama}${c.info ? ` (${c.info})` : ''}`);
    if (!daftar.length) { kotak.textContent = 'Belum ada kegiatan selesai dalam 7 hari terakhir.'; return; }

    tombol.disabled = true;
    kotak.textContent = 'AI sedang menulis laporan...';
    try {
      const jawab = await tanya(kunci, 'Tulis laporan singkat dalam bahasa Indonesia, teks biasa tanpa markdown, ' +
        'tentang kegiatan saya dalam 7 hari terakhir: ringkasan, hal yang sudah baik, dan 2 saran.\n\n' + daftar.join('\n'));
      localStorage.setItem(KUNCI_AI, kunci);
      localStorage.setItem(LAPORAN, jawab);
      kotak.textContent = jawab;
      isian.value = '';
    } catch (e) {
      if (/api key/i.test(e.message)) localStorage.removeItem(KUNCI_AI);
      kotak.textContent = 'Gagal membuat laporan: ' + e.message;
    }
    tombol.disabled = false;
    aturIsian();
  };
})();
