// Tab Hasil: merangkum kegiatan yang sudah selesai, dihitung langsung dari catatan.
(() => {
  let periode = 'Kegiatan';
  const HARI_MS = 86400000;
  const KUNCI_AWAL_MINGGU = 'kharian-awal-minggu';
  const tgl = (d, opsi) => d.toLocaleDateString('id-ID', opsi);
  const pendek = { day: 'numeric', month: 'short', year: 'numeric' };
  const panjang = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' };
  const durasi = c => Math.max(0, Math.round((c.akhir - mulaiMs(c)) / 60000));
  const teksDurasi = menit => {
    const j = Math.floor(menit / 60), m = menit % 60;
    return [j && `${j} jam`, (m || !j) && `${m} menit`].filter(Boolean).join(' ');
  };
  const kotak = isi => `<div class="box">${isi}</div>`;
  const baris = (judul, ...rinci) =>
    `<div class="baris isi"><b>${esc(judul)}</b>${rinci.filter(Boolean).map(r => `<small>${esc(r)}</small>`).join('')}</div>`;

  const tanggalHariIni = () => {
    if (typeof tglLokal === 'function') return tglLokal();
    const d = new Date();
    return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  };
  const keUtcHari = s => {
    const [y, m, h] = String(s).split('-').map(Number);
    return Date.UTC(y, m - 1, h);
  };
  const lokalDariUtc = ms => {
    const x = new Date(ms);
    return new Date(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate());
  };
  // Tanggal patokan 1 minggu disimpan sekali agar dimulai dari hari ini
  // dan kelompok mingguan tidak bergeser setiap hari.
  function awalMingguMs() {
    let s = '';
    try { s = localStorage.getItem(KUNCI_AWAL_MINGGU) || ''; } catch (e) {}
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) {
      s = tanggalHariIni();
      try { localStorage.setItem(KUNCI_AWAL_MINGGU, s); } catch (e) {}
    }
    return keUtcHari(s);
  }

  // Kunci dan judul kelompok sesuai periode. 1 Minggu dihitung per 7 hari sejak tanggal patokan awal.
  function kelompok(c) {
    const d = new Date(c.tanggal + 'T00:00');
    if (periode === '1 Hari') return [c.tanggal, tgl(d, panjang)];
    if (periode === '1 Bulan') return [c.tanggal.slice(0, 7), tgl(d, { month: 'long', year: 'numeric' })];
    if (periode === '1 Tahun') return [c.tanggal.slice(0, 4), c.tanggal.slice(0, 4)];
    const awalMs = awalMingguMs();
    const cMs = keUtcHari(c.tanggal);
    const blok = Math.floor((cMs - awalMs) / (7 * HARI_MS));
    const mulaiBlok = awalMs + blok * 7 * HARI_MS;
    const akhirBlok = mulaiBlok + 6 * HARI_MS;
    return [mulaiBlok, `${tgl(lokalDariUtc(mulaiBlok), pendek)} sampai ${tgl(lokalDariUtc(akhirBlok), pendek)}`];
  }

  function rangkum(selesai) {
    const grup = new Map();
    selesai.forEach(c => {
      const [kunci, judul] = kelompok(c), nama = c.nama.toLowerCase(), menit = durasi(c);
      if (!grup.has(kunci)) grup.set(kunci, { judul, jumlah: 0, menit: 0, per: new Map() });
      const g = grup.get(kunci), p = g.per.get(nama) || { nama: c.nama, jumlah: 0, menit: 0 };
      g.jumlah++; g.menit += menit; p.jumlah++; p.menit += menit;
      g.per.set(nama, p);
    });
    return [...grup.values()].map(g => kotak(
      `<h2>${esc(g.judul)}</h2><p class="kosong">${g.jumlah} kegiatan, total ${teksDurasi(g.menit)}</p>` +
      [...g.per.values()].sort((a, b) => b.menit - a.menit)
        .map(p => baris(p.nama, `${p.jumlah} kali, ${teksDurasi(p.menit)}`)).join('')
    )).join('');
  }

  function tampilHasil() {
    const selesai = data
      .filter(c => c && c.akhir && c.akhir <= Date.now() && Number.isFinite(mulaiMs(c)))
      .sort((a, b) => mulaiMs(b) - mulaiMs(a));
    $('isiHasil').innerHTML = !selesai.length
      ? kotak('<p class="kosong">Belum ada hasil. Hasil muncul setelah kegiatan selesai.</p>')
      : periode !== 'Kegiatan' ? rangkum(selesai)
      : kotak(selesai.map(c => baris(c.nama,
          `${tgl(new Date(mulaiMs(c)), pendek)}, ${c.jam} sampai ${jamDari(c.akhir)} (${teksDurasi(durasi(c))})`,
          c.info)).join(''));
  }

  document.querySelectorAll('#periode button').forEach(b =>
    b.addEventListener('click', () => { periode = b.textContent; tampilHasil(); }));
  document.querySelector('[data-go="hasil"]').addEventListener('click', tampilHasil);
  setInterval(tampilHasil, 20000);
  tampilHasil();
})();
