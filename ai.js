// AI Kharian: laporan di tab Hasil dan saran di tab AI, lewat server perantara.
// Kunci Gemini ada di server, tidak di aplikasi. Pengguna tidak perlu memasukkan apa pun.
const AI = (() => {
  // Alamat server perantara, diakhiri /kharian-ai. Ganti host-nya dengan alamat server Anda.
  const ALAMAT = 'https://GANTI-SERVER-ANDA.onrender.com/kharian-ai';
  // Server gratis bangun sekitar satu menit setelah lama tidak dipakai, jadi batasnya lebih lama.
  const BATAS_WAKTU = 120000;
  const LAPORAN = 'kharian-laporan-ai';
  const el = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const tglLokal = () => {
    const d = new Date();
    return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  };
  const jamDari = ms => new Date(ms).toTimeString().slice(0, 5);
  let sibuk = false, galat = '';

  const baca = k => {
    try {
      const v = JSON.parse(localStorage.getItem(k));
      return Array.isArray(v) ? v : [];
    } catch (e) {
      return [];
    }
  };
  const kunciChat = () => 'kharian-ai-' + tglLokal();
  const chat = () => baca(kunciChat());
  const simpanChat = a => localStorage.setItem(kunciChat(), JSON.stringify(a));
  const sudahSelesai = c => !!c.akhir && c.akhir <= Date.now();

  // Pengenal perangkat untuk pembatasan di server. Dibuat sekali, lalu disimpan di HP.
  const idPerangkat = () => {
    let id = localStorage.getItem('kharian-perangkat');
    if (!id || !/^[A-Za-z0-9-]{8,128}$/.test(id)) {
      id = 'hp-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
      localStorage.setItem('kharian-perangkat', id);
    }
    return id;
  };

  // Mengirim permintaan ke server. Jenis: 'saran' atau 'laporan'.
  async function panggil(jenis, kegiatan, percakapan) {
    if (ALAMAT.includes('GANTI')) throw new Error('Alamat server AI belum diisi di ai.js.');
    const ctrl = new AbortController();
    const batas = setTimeout(() => ctrl.abort(), BATAS_WAKTU);
    try {
      const res = await fetch(ALAMAT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deviceId: idPerangkat(),
          jenis,
          kegiatan: kegiatan.map(c => ({ tanggal: c.tanggal, jam: c.jam, selesai: jamDari(c.akhir), nama: c.nama, info: c.info || '' })),
          percakapan: percakapan.map(m => ({ peran: m.peran, teks: m.teks }))
        }),
        signal: ctrl.signal
      });
      const j = (await res.json().catch(() => ({}))) || {};
      if (!res.ok || !j.teks) {
        const e = new Error(j.galat || 'Layanan AI sedang bermasalah. Coba lagi nanti.');
        e.kode = res.status;
        throw e;
      }
      return j.teks;
    } finally {
      clearTimeout(batas);
    }
  }

  function galatTeks(e) {
    if (e.name === 'AbortError') return 'Server terlalu lama menjawab. Mungkin sedang bangun, coba lagi sebentar lagi.';
    if (e instanceof TypeError) return 'Tidak bisa terhubung ke server. Periksa internet, lalu coba lagi.';
    return e.message;
  }

  async function buatLaporan() {
    const kotak = el('laporanAI'), tombol = el('buatLaporan');
    const list = baca('kharian-catatan')
      .filter(c => sudahSelesai(c) && c.akhir >= Date.now() - 7 * 86400000)
      .sort((a, b) => (a.tanggal + a.jam).localeCompare(b.tanggal + b.jam));
    if (!list.length) { kotak.textContent = 'Belum ada kegiatan selesai dalam 7 hari terakhir.'; return; }
    tombol.disabled = true;
    kotak.textContent = 'AI sedang menulis laporan. Kalau server baru bangun, ini bisa sampai satu menit.';
    try {
      const teks = await panggil('laporan', list, []);
      localStorage.setItem(LAPORAN, teks);
      kotak.textContent = teks;
    } catch (e) {
      kotak.textContent = 'Gagal membuat laporan: ' + galatTeks(e);
    } finally {
      tombol.disabled = false;
    }
  }

  // Null kalau belum ada kegiatan hari ini, atau belum semuanya selesai.
  function siapEvaluasi() {
    const hari = baca('kharian-catatan').filter(c => c.tanggal === tglLokal());
    return hari.length && hari.every(c => sudahSelesai(c)) ? hari : null;
  }

  async function kirim(pesan) {
    const hari = siapEvaluasi();
    if (!hari || sibuk) return;
    galat = '';
    sibuk = true;
    try {
      const a = chat();
      if (pesan) { a.push({ peran: 'user', teks: pesan }); simpanChat(a); }
      render();
      const saran = await panggil('saran', hari, a);
      a.push({ peran: 'ai', teks: saran });
      simpanChat(a);
    } catch (e) {
      galat = galatTeks(e);
      if (e.kode !== 429) galat += ' Ketuk Kirim untuk mencoba lagi.';
    } finally {
      sibuk = false;
      render();
    }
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
    el('aiInfo').textContent = sibuk ? 'Menyusun saran. Kalau server baru bangun, ini bisa sampai satu menit.' : galat;
    el('aiPesan').innerHTML = a.map(m => `<div class="gel ${m.peran}">${esc(m.teks)}</div>`).join('');
    el('aiBalas').disabled = el('aiKirim').disabled = sibuk;
    // Saran pertama diminta otomatis sekali per hari hanya saat tab AI dibuka.
    const layarAi = el('ai');
    if (!a.length && !sibuk && !galat && layarAi && !layarAi.hidden) kirim('');
  }

  function init() {
    // Kunci dari versi sebelumnya tidak dipakai lagi, jadi dihapus dari HP ini.
    localStorage.removeItem('kharian-kunci-ai');
    el('laporanAI').textContent = localStorage.getItem(LAPORAN) || 'Belum ada laporan.';
    el('buatLaporan').onclick = buatLaporan;
    el('aiKirim').onclick = () => {
      const teks = el('aiBalas').value.trim();
      const a = chat(), terakhir = a[a.length - 1];
      // Kosong hanya boleh dikirim untuk mengulang balasan yang gagal, atau untuk meminta saran pertama.
      if (!teks && terakhir && terakhir.peran === 'ai') return;
      el('aiBalas').value = '';
      kirim(teks);
    };
  }

  return { init, render };
})();
