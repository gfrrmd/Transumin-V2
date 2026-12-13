# Changelog

Semua perubahan penting proyek dicatat di sini. Format tanggal: YYYY-MM-DD.

## 2026-12-13 — Kelanjutan dari transumin-app-v8.zip

### Ditambah
- `PROJECT_STATUS.md`: penilaian progres hasil audit ZIP terhadap master
  prompt (fitur terverifikasi, sebagian, bug, keterbatasan, langkah berikutnya).
- `CHANGELOG.md` (file ini).
- `docs/MASTER_PROMPT.md`: salinan master prompt asli agar persyaratan proyek
  ikut terbawa di repo/ZIP.

### Diverifikasi (tanpa perubahan perilaku)
- `npm run build:data` sukses untuk kelima feed GTFS; validasi tanpa temuan.
- `npm test`: 20/20 lolos.
- Contoh data asli: planner Manggarai → Bundaran HI Bank Jakarta dan
  Blok M → Kota; countdown KRL Manggarai dan Transjakarta Blok M.

### Diperbaiki
- Overlay pencarian kini tertutup saat hasil diklik (sebelumnya dialog tetap
  menutupi halaman tujuan).
- Daftar stasiun terdekat dihitung ulang saat radius/moda berubah; kegagalan
  lokasi menawarkan pencarian manual yang membuka overlay.
- Penanda simulasi rute memakai ulang elemen yang sama sehingga geraknya
  benar-benar beranimasi; jam layanan berbasis frequencies memakai
  keberangkatan terakhir sebenarnya, bukan `end_time`.
- Pembaruan countdown stasiun tidak lagi menggambar ulang seluruh halaman
  (posisi scroll dan fokus tombol aman).
- Build membersihkan `public/data/` lama setelah semua feed berhasil
  diparsing, sehingga file rute usang tidak tertinggal.
- Instalasi service worker tidak gagal total bila precache data gagal;
  navigasi offline jatuh ke shell tersimpan.

### Ditambah
- Beranda: akses cepat moda, catatan info gangguan yang jujur, dan tautan
  pengumuman resmi operator dari `agency.txt`. Pencarian stasiun ikut
  mencocokkan nama operator (mis. "krl manggarai").
- Detail stasiun: koordinat, ID/kode stop, rute yang melayani, keberangkatan
  pertama/terakhir hari ini, sambungan terdekat berlabel estimasi,
  aksesibilitas dari `wheelchair_boarding`, nomor KA, dan tombol
  rencanakan dari/ke stasiun ini.
- Perencana: pilihan tanggal/jam berangkat, trip besok pagi untuk berangkat
  larut malam, sambungan resmi `transfers.txt`, jalan kaki berantai terbatas,
  kartu ringkasan dengan label Rekomendasi dan "Lihat detail", total jalan
  kaki, titik transfer, dan tombol tukar asal/tujuan.
- Favorit dapat dihapus satu per satu; halaman Data offline menampilkan
  operator, sumber, dan versi feed.
- Pipeline: field stop/rute/trip tambahan dipertahankan, agency dan penerbit
  feed masuk manifest, daftar tabel GTFS yang tersedia dicatat, validasi
  referensi fare/frekuensi/transfer/stasiun induk.
- PWA: ikon PNG 192/512 dan maskable; `transfers.json` ikut unduhan offline.
- `.gitignore`; 8 tes baru (total 28) untuk planner, jadwal, validasi, dan
  pencarian.

### Diverifikasi ulang
- `npm run build:data` dan `npm test` (28/28) lolos; `src/lib` dan
  `public/lib` sinkron.
- Data asli: Manggarai → Bundaran HI Bank Jakarta 19 mnt/1 transfer;
  Blok M → Kota menemukan opsi 0–3 transfer (rute 1 langsung memang tidak ada
  pada pola GTFS saat ini); Manggarai → Bogor berangkat 23.50 menemukan kereta
  lewat tengah malam; countdown Manggarai menampilkan nomor KA.
- Aset aplikasi dan data tersaji HTTP 200 dari server statis lokal.
