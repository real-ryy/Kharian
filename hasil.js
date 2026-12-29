// Hasil: ringkasan kegiatan yang sudah selesai, disimpan permanen di riwayat.
const Hasil = (() => {
  const KUNCI_RIWAYAT = 'kharian-riwayat';
  const HARI = 86400000;
  const batas = { 'Kegiatan': 0, '1 Hari': 1, '1 Minggu': 7, '1 Bulan': 30, '1 Tahun': 365 };
  let riwayat = [];
  let periode = 'Kegiatan';
  try { riwayat = JSON.parse(localStorage.getItem(KUNCI_RIWAYAT)) || []; } catch (e) { riwayat = []; }

  const mulaiMs = c => new Date(c.tanggal + 'T' + c.jam).getTime();
  const esc = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const tglLokal = () => {
    const d = new Date();
    return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  };

  function arsipkan(c) {
    if (!c.akhir || c.akhir > Date.now() || riwayat.some(r => r.id === c.id)) return;
    riwayat.push({ id: c.id, nama: c.nama, tanggal: c.tanggal, mulai: mulaiMs(c), akhir: c.akhir });
    localStorage.setItem(KUNCI_RIWAYAT, JSON.stringify(riwayat));
  }

  const durasiText = ms => {
    const menit = Math.round(ms / 60000), j = Math.floor(menit / 60), m = menit % 60;
    return j ? `${j} jam ${m} menit` : `${m} menit`;
  };

  function render() {
    const dari = Date.now() - batas[periode] * HARI;
    const dalam = periode === '1 Hari'
      ? riwayat.filter(r => r.tanggal === tglLokal())
      : riwayat.filter(r => periode === 'Kegiatan' || r.mulai >= dari);

    const kelompok = {};
    dalam.forEach(r => {
      const k = kelompok[r.nama] || (kelompok[r.nama] = { nama: r.nama, n: 0, ms: 0 });
      k.n++; k.ms += r.akhir - r.mulai;
    });
    const daftar = Object.values(kelompok).sort((a, b) => b.ms - a.ms);
    const total = dalam.reduce((s, r) => s + (r.akhir - r.mulai), 0);
    const maks = daftar[0] ? daftar[0].ms : 1;

    document.getElementById('hasilRingkasan').textContent = daftar.length
      ? `${dalam.length} kegiatan selesai, total ${durasiText(total)}.`
      : 'Belum ada kegiatan selesai pada periode ini. Hasil muncul setelah kegiatan selesai dan tersimpan selamanya.';
    document.getElementById('hasilDaftar').innerHTML = daftar.map(k =>
      `<li><div class="isi"><b>${esc(k.nama)}</b><small>${k.n} kali · ${durasiText(k.ms)}</small>
        <div class="bar"><span style="width:${Math.round(k.ms / maks * 100)}%"></span></div></div></li>`
    ).join('');
  }

  document.querySelectorAll('#periode button').forEach(b => b.onclick = () => {
    periode = b.textContent;
    document.querySelectorAll('#periode button').forEach(x => x.setAttribute('aria-pressed', x === b));
    render();
  });

  return { arsipkan, render };
})();
