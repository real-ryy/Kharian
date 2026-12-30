// Tab Hasil: merangkum kegiatan yang sudah selesai, dihitung langsung dari catatan.
(() => {
  let periode = 'Kegiatan';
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

  // Kunci dan judul kelompok sesuai periode. Minggu dimulai hari Senin.
  function kelompok(c) {
    const d = new Date(c.tanggal + 'T00:00');
    if (periode === '1 Hari') return [c.tanggal, tgl(d, panjang)];
    if (periode === '1 Bulan') return [c.tanggal.slice(0, 7), tgl(d, { month: 'long', year: 'numeric' })];
    if (periode === '1 Tahun') return [c.tanggal.slice(0, 4), c.tanggal.slice(0, 4)];
    d.setDate(d.getDate() - (d.getDay() + 6) % 7);
    const minggu = new Date(d);
    minggu.setDate(d.getDate() + 6);
    return [d.getTime(), `${tgl(d, pendek)} sampai ${tgl(minggu, pendek)}`];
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
      `<h2>${g.judul}</h2><p class="kosong">${g.jumlah} kegiatan, total ${teksDurasi(g.menit)}</p>` +
      [...g.per.values()].sort((a, b) => b.menit - a.menit)
        .map(p => baris(p.nama, `${p.jumlah} kali, ${teksDurasi(p.menit)}`)).join('')
    )).join('');
  }

  function tampilHasil() {
    const selesai = data.filter(c => c.akhir && c.akhir <= Date.now()).sort((a, b) => mulaiMs(b) - mulaiMs(a));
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
