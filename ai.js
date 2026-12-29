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

  const kunci = () => 'kharian-ai-' + tglLokal();
  const chat = () => { try { return JSON.parse(localStorage.getItem(kunci())) || []; } catch (e) { return []; } };
  const simpan = a => localStorage.setItem(kunci(), JSON.stringify(a));

  // Data catatan diambil dari catatan.js lewat window.dataKharian.
  function siapEvaluasi() {
    const data = window.dataKharian || [];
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
    render(true);
    try {
      const res = await fetch(ALAMAT, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tanggal: tglLokal(),
          kegiatan: hari.map(c => ({ nama: c.nama, jam: c.jam, selesai: jamDari(c.akhir) })),
          percakapan: a
        })
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const { saran } = await res.json();
      a.push({ peran: 'ai', teks: saran });
      simpan(a);
    } catch (e) {
      galat = 'Saran belum bisa diambil. Periksa koneksi lalu coba lagi.';
    } finally {
      sibuk = false;
      render();
    }
  }

  function render(memuat) {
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
    el('aiInfo').textContent = memuat ? 'Menyusun saran...' : galat;
    el('aiPesan').innerHTML = a.map(m => `<div class="gel ${m.peran}">${esc(m.teks)}</div>`).join('');
    el('aiBalas').disabled = sibuk;
    el('aiKirim').disabled = sibuk;
    // Saran pertama diminta otomatis sekali per hari.
    if (!a.length && !sibuk && !galat) kirim('');
  }

  function init() {
    el('aiKirim').onclick = () => {
      const teks = el('aiBalas').value.trim();
      if (!teks) return;
      el('aiBalas').value = '';
      kirim(teks);
    };
  }

  return { init, render };
})();
