// AI Kharian: laporan di tab Hasil dan saran di tab AI, langsung ke Gemini.
// Kunci API ditempel di aplikasi dan disimpan di HP ini. Jangan ditulis di kode.
const AI = (() => {
  const KUNCI_AI = 'kharian-kunci-ai', LAPORAN = 'kharian-laporan-ai';
  const MODEL = ['gemini-flash-latest', 'gemini-flash-lite-latest'];
  const el = id => document.getElementById(id);
  const esc = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const tglLokal = () => {
    const d = new Date();
    return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  };
  const jamDari = ms => new Date(ms).toTimeString().slice(0, 5);
  let sibuk = false, galat = '';

  const adaKunci = () => !!localStorage.getItem(KUNCI_AI);
  const baca = k => { try { return JSON.parse(localStorage.getItem(k)) || []; } catch (e) { return []; } };
  const kunciChat = () => 'kharian-ai-' + tglLokal();
  const chat = () => baca(kunciChat());
  const simpanChat = a => localStorage.setItem(kunciChat(), JSON.stringify(a));
  const sudahSelesai = c => c.akhir && c.akhir <= Date.now();
  const daftar = list => list.map(c =>
    `- ${c.tanggal} ${c.jam} sampai ${jamDari(c.akhir)}: ${c.nama}${c.info ? ` (${c.info})` : ''}`).join('\n');

  // Kalau model pertama penuh atau kena batas, coba model yang lebih ringan.
  async function gemini(sistem, contents) {
    let pesan = '';
    for (const model of MODEL) {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': localStorage.getItem(KUNCI_AI) },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: sistem }] }, contents })
      });
      const j = await res.json().catch(() => ({}));
      const teks = (j.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('').trim();
      if (res.ok && teks) return teks;
      pesan = res.status === 429 ? 'Kuota gratis sedang habis. Coba lagi nanti.'
        : j.error?.message || 'AI tidak memberi jawaban. Coba lagi.';
      if (![200, 404, 429, 500, 503].includes(res.status)) break;
    }
    throw new Error(pesan);
  }

  function aturKunci() {
    el('aiKunciBox').hidden = adaKunci();
    el('gantiKunci').hidden = !adaKunci();
  }

  // Kunci yang salah dihapus supaya kotak isian muncul lagi.
  function tanganiGalat(e) {
    if (/api key/i.test(e.message)) { localStorage.removeItem(KUNCI_AI); aturKunci(); }
    return e instanceof TypeError ? 'Tidak bisa terhubung. Periksa internet.' : e.message;
  }

  async function buatLaporan() {
    const kotak = el('laporanAI'), tombol = el('buatLaporan');
    if (!adaKunci()) { kotak.textContent = 'Tempel kunci API, lalu ketuk Simpan kunci.'; return; }
    const list = baca('kharian-catatan')
      .filter(c => sudahSelesai(c) && c.akhir >= Date.now() - 7 * 86400000)
      .sort((a, b) => (a.tanggal + a.jam).localeCompare(b.tanggal + b.jam));
    if (!list.length) { kotak.textContent = 'Belum ada kegiatan selesai dalam 7 hari terakhir.'; return; }
    tombol.disabled = true;
    kotak.textContent = 'AI sedang menulis laporan...';
    try {
      const teks = await gemini(
        'Tulis laporan singkat dalam Bahasa Indonesia, teks biasa tanpa markdown: ringkasan, hal yang sudah baik, dan dua saran.',
        [{ role: 'user', parts: [{ text: 'Kegiatan saya 7 hari terakhir:\n' + daftar(list) }] }]);
      localStorage.setItem(LAPORAN, teks);
      kotak.textContent = teks;
    } catch (e) {
      kotak.textContent = 'Gagal membuat laporan: ' + tanganiGalat(e);
    }
    tombol.disabled = false;
  }

  // Null kalau belum ada kegiatan hari ini atau belum semua selesai.
  function siapEvaluasi() {
    const hari = baca('kharian-catatan').filter(c => c.tanggal === tglLokal());
    return hari.length && hari.every(sudahSelesai) ? hari : null;
  }

  async function kirim(pesan) {
    const hari = siapEvaluasi();
    if (!hari || sibuk) return;
    galat = '';
    if (!adaKunci()) { galat = 'Tempel kunci API di tab Hasil dulu.'; return render(); }
    sibuk = true;
    const a = chat();
    if (pesan) { a.push({ peran: 'user', teks: pesan }); simpanChat(a); }
    render();
    try {
      const contents = [{ role: 'user', parts: [{ text: 'Kegiatan hari ini:\n' + daftar(hari) }] }];
      a.forEach(m => contents.push({ role: m.peran === 'ai' ? 'model' : 'user', parts: [{ text: m.teks }] }));
      const saran = await gemini(
        'Anda pendamping evaluasi kegiatan harian. Jawab dalam Bahasa Indonesia, teks biasa tanpa markdown. ' +
        'Beri saran singkat, hangat, dan konkret. Jangan menghakimi.', contents);
      a.push({ peran: 'ai', teks: saran });
      simpanChat(a);
    } catch (e) {
      galat = tanganiGalat(e);
    }
    sibuk = false;
    render();
  }

  function render() {
    const hari = siapEvaluasi();
    el('aiForm').hidden = !hari;
    if (!hari) {
      el('aiInfo').textContent = 'Saran dari AI muncul setelah semua kegiatan hari ini selesai.';
      el('aiPesan').innerHTML = '';
      return;
    }
    const a = chat();
    el('aiInfo').textContent = sibuk ? 'Menyusun saran...' : galat;
    el('aiPesan').innerHTML = a.map(m => `<div class="gel ${m.peran}">${esc(m.teks)}</div>`).join('');
    el('aiBalas').disabled = el('aiKirim').disabled = sibuk;
    // Saran pertama diminta otomatis sekali per hari.
    if (!a.length && !sibuk && !galat) kirim('');
  }

  function init() {
    el('laporanAI').textContent = localStorage.getItem(LAPORAN) || 'Belum ada laporan.';
    aturKunci();
    el('simpanKunci').onclick = () => {
      const kunci = el('kunciAI').value.trim();
      if (!kunci) { el('laporanAI').textContent = 'Tempel kuncinya dulu.'; return; }
      localStorage.setItem(KUNCI_AI, kunci);
      el('kunciAI').value = '';
      galat = '';
      aturKunci();
      el('laporanAI').textContent = 'Kunci tersimpan. Ketuk Buat laporan.';
    };
    el('gantiKunci').onclick = () => { localStorage.removeItem(KUNCI_AI); aturKunci(); };
    el('buatLaporan').onclick = buatLaporan;
    el('aiKirim').onclick = () => {
      const teks = el('aiBalas').value.trim();
      if (!teks && chat().length) return; // Kirim kosong hanya untuk mencoba lagi saran pertama.
      el('aiBalas').value = '';
      kirim(teks);
    };
  }

  return { init, render };
})();
