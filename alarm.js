// Alarm Kharian: jadwal notifikasi dengan nada alarm dan getar lewat Capacitor (aplikasi Android/iOS).
const Alarm = (() => {
  const SALURAN = 'alarm-kharian-2';
  const SALURAN_LAMA = 'alarm-kharian-1';
  const ID_TES = 2000000001;
  const cap = window.Capacitor;
  const asli = !!(cap && cap.isNativePlatform && cap.isNativePlatform());
  const platform = asli && cap.getPlatform ? cap.getPlatform() : 'web';
  const isAndroid = platform === 'android';
  const LN = asli ? ((cap.Plugins && cap.Plugins.LocalNotifications) || cap.registerPlugin('LocalNotifications')) : null;
  const info = teks => { const e = document.getElementById('alarmInfo'); if (e) e.textContent = teks; };
  const pesan = e => (e && e.message) || String(e);

  async function siapSaluran() {
    if (!isAndroid) return true;
    try {
      try { await LN.deleteChannel({ id: SALURAN_LAMA }); } catch (e) {}
      await LN.createChannel({
        id: SALURAN, name: 'Alarm Kharian', description: 'Nada alarm dan getar saat kegiatan mulai dan selesai',
        importance: 5, visibility: 1, vibration: true, sound: 'alarm_kharian.wav'
      });
      return true;
    } catch (e) { info('Gagal membuat saluran alarm: ' + pesan(e)); return false; }
  }

  async function izin() {
    if (!LN) return info('Alarm hanya berfungsi di aplikasi Kharian (APK/IPA), tidak di Chrome.');
    try {
      let s = await LN.checkPermissions();
      if (s.display !== 'granted') s = await LN.requestPermissions();
      if (isAndroid) {
        let tepat = 'tidak diketahui';
        try { tepat = (await LN.checkExactNotificationSetting()).exact_alarm; } catch (e) {}
        info(`Izin notifikasi: ${s.display}. Izin alarm tepat waktu: ${tepat}.`);
        if (tepat === 'denied') {
          try { await LN.changeExactNotificationSetting(); } catch (e) {}
        }
      } else {
        info(`Izin notifikasi: ${s.display}.`);
      }
      return s.display === 'granted';
    } catch (e) { info('Gagal meminta izin: ' + pesan(e)); return false; }
  }

  async function tes() {
    if (!LN) return info('Alarm hanya berfungsi di aplikasi Kharian (APK/IPA), tidak di Chrome.');
    if (!(await izin()) || !(await siapSaluran())) return;
    try {
      await LN.schedule({ notifications: [{
        id: ID_TES, title: 'Tes alarm Kharian', body: 'Kalau Anda mendengar notifikasi alarm ini, alarm Kharian berfungsi.',
        ...(isAndroid ? { channelId: SALURAN } : {}),
        schedule: { at: new Date(Date.now() + 60000), allowWhileIdle: true }
      }] });
      info('Tes dijadwalkan. Tutup aplikasi, lalu tunggu 1 menit sampai alarm berbunyi.');
    } catch (e) { info('Gagal menjadwalkan tes: ' + pesan(e)); }
  }

  const idDari = (c, jenis) => (Math.abs(Math.floor(c.id)) % 100000000) * 2 + (jenis === 'selesai' ? 1 : 0);

  // Menyusun ulang semua jadwal dari daftar catatan: batalkan yang lama, pasang yang baru.
  async function sinkron(data) {
    if (!LN) return;
    try {
      if ((await LN.checkPermissions()).display !== 'granted') return;
      if (!(await siapSaluran())) return;
      const { notifications } = await LN.getPending();
      const lama = (notifications || []).filter(n => n.id !== ID_TES).map(n => ({ id: n.id }));
      if (lama.length) await LN.cancel({ notifications: lama });
      const kini = Date.now(), baru = [];
      (Array.isArray(data) ? data : []).forEach(c => {
        if (!c || c.alarm === false || !Number.isFinite(c.id)) return;
        [['mulai', new Date(c.tanggal + 'T' + c.jam).getTime()], ['selesai', c.akhir]].forEach(([jenis, waktu]) => {
          if (!Number.isFinite(waktu) || waktu <= kini + 3000) return;
          baru.push({ waktu, n: {
            id: idDari(c, jenis),
            title: jenis === 'mulai' ? `${c.nama} dimulai` : `${c.nama} selesai`,
            body: jenis === 'mulai' ? `Mulai pukul ${c.jam}` : 'Kegiatan selesai',
            ...(isAndroid ? { channelId: SALURAN } : {}),
            schedule: { at: new Date(waktu), allowWhileIdle: true }
          } });
        });
      });
      const pilih = baru.sort((a, b) => a.waktu - b.waktu).slice(0, 200).map(x => x.n);
      if (pilih.length) await LN.schedule({ notifications: pilih });
      info(pilih.length ? `Alarm aktif untuk ${pilih.length} jadwal berikutnya.` : 'Belum ada jadwal alarm berikutnya.');
    } catch (e) { info('Gagal mengatur alarm: ' + pesan(e)); }
  }

  function mulai(data) {
    if (!LN) return info('Alarm hanya berfungsi di aplikasi Kharian (APK/IPA), tidak di Chrome.');
    sinkron(data);
  }

  return { izin, tes, sinkron, mulai };
})();
