// Tab AI: saran evaluasi setelah semua kegiatan hari ini selesai.
const AI = (() => {
  // Isi dengan alamat server perantara Anda. Kunci API jangan ditaruh di aplikasi.
  const ALAMAT = 'https://GANTI-SERVER-ANDA/kharian-ai';
  const el = id => document.getElementById(id);
  const esc = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const tglLokal = () => {
    const d = new Date();
    return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  };
  const jamDari = ms => new Date(ms).toTimeString().slice(0, 5);
  let sibuk = false, galat = '';

  // Server membatasi permintaan per HP, jadi tiap HP perlu satu ID acak yang tetap.
  const idPerangkat = () => {
    let id = localStorage.getItem('kharian-perangkat');
    if (!id) {
      id = 'hp-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
      localStorage.setItem('kharian-perangkat', id);
    }
    return id;
  };

  const kunci = () => 'kharian-ai-' + tglLokal();
  const chat = () => { try { return JSON.parse(localStorage.getItem(kunci())) || []; } catch (e) { return []; } };
  const simpan = a => localStorage.setItem(kunci(), JSON.stringify(a));

  // Kegiatan hari ini dari penyimpanan catatan.js. Null kalau belum semua selesai.
  function siapEvaluasi() {
    let data = [];
    try { data = JSON.parse(localStorage.getItem('kharian-catatan')) || []; } catch (e) {}
    const kini = Date.now();
    const hari = data.filter(c => c.tanggal === tglLokal());
    return hari.length && hari.every(c => c.akhir && c.akhir <= kini) ? hari : null;
  }

  async function kirim(pesan) {
    const hari = siapEvaluasi();
    if (!hari || sibuk) return;
    galat = '';
    if (ALAMAT.includes('GANTI')) { galat = 'Alamat server AI belum diisi di ai.js.'; return render(); }
    sibuk = true;
    const a = chat();
    if (pesan) { a.push({ peran: 'user', teks: pesan }); simpan(a); }
    render();
    try {
      const res = await fetch(ALAMAT, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deviceId: idPerangkat(),
          tanggal: tglLokal(),
          kegiatan: hari.map(c => ({ nama: c.nama, jam: c.jam, selesai: jamDari(c.akhir) })),
          percakapan: a
        })
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.saran) throw new Error(j.galat || 'Saran belum bisa diambil. Coba lagi nanti.');
      a.push({ peran: 'ai', teks: j.saran });
      simpan(a);
    } catch (e) {
      galat = e instanceof TypeError ? 'Server tidak bisa dihubungi. Periksa koneksi lalu coba lagi.' : e.message;
    } finally {
      sibuk = false;
      render();
    }
  }

  function render() {
    const hari = siapEvaluasi();
    const form = el('aiForm');
    if (!hari) {
      el('aiInfo').textContent = 'Saran dari AI muncul setelah semua kegiatan hari ini selesai.';
      el('aiPesan').innerHTML = '';
      form.hidden = true;
      return;
    }
    form.hidden = false;
    const a = chat();
    el('aiInfo').textContent = sibuk ? 'Menyusun saran...' : galat;
    el('aiPesan').innerHTML = a.map(m => `<div class="gel ${m.peran}">${esc(m.teks)}</div>`).join('');
    el('aiBalas').disabled = sibuk;
    el('aiKirim').disabled = sibuk;
    // Saran pertama diminta otomatis sekali per hari.
    if (!a.length && !sibuk && !galat) kirim('');
  }

  function init() {
    el('aiKirim').onclick = () => {
      const teks = el('aiBalas').value.trim();
      if (!teks && chat().length) return; // Kirim kosong hanya untuk mencoba lagi saran pertama.
      el('aiBalas').value = '';
      kirim(teks);
    };
  }

  return { init, render };
})();
