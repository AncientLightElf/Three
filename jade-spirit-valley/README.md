# Immortal Cultivations Realm

Prototipe dunia kultivasi yang bisa dijelajahi: TypeScript, Three.js, Vite. Peta 2 × 2 km ini adalah **pesisir tenggara sebuah benua**; laut hanya di sisi tenggara, daratan dan pegunungan menerus ke barat dan utara.

## Menjalankan

Butuh Node.js 20.19+ atau 22.12+ dan browser desktop dengan WebGL 2.

```bash
npm install
npm run dev
```

Buka alamat yang ditampilkan Vite (biasanya `http://localhost:5173`). Build produksi: `npm run build`, lalu `npm run preview`. Semua aset sudah ada di repo, tidak perlu unduhan tambahan.

## Kontrol

| Desktop | Mobile | Aksi |
|---|---|---|
| WASD | geser sisi kiri | jalan |
| Mouse | geser sisi kanan | arah kamera |
| Shift | dorong stick sampai ujung | sprint |
| Space | tombol lompat | lompat / naik di air |
| Klik kiri / J | tombol tongkat | jurus tongkat, tekan berulang untuk 4 pukulan beruntun |
| Klik kanan / F | menu wajah | jurus panjang: bunga tongkat, bangau, harimau turun, kincir langit, salam |
| 1–6 | menu wajah | menari (tekan lagi untuk berhenti), kibas rambut, marah, malu, menggoda, yandere |
| E | menu wajah | ngobrol sesuai waktu dan tempat |
| C | tombol ganti | ganti karakter (elf / Inosuke) |
| Scroll | – | jarak kamera |
| M | tap minimap | peta dunia |
| T | tap jam | percepat waktu |
| N | – | suara hidup / mati |
| Masuk ke portal | sama | pilih tujuan |

Grafis dipilih di layar loading (Ringan, Sedang, Tinggi, Ultra) dan diingat. Awalnya Tinggi di semua perangkat, dan turun ke Ringan kalau game dua kali berturut-turut ditutup paksa oleh sistem. Resolusi HP naik sampai 2x ukuran CSS dan turun sendiri kalau fps di bawah 32.

Parameter URL: `?q=low|medium|high|ultra`, `?t=17.6` (jam mulai), `?char=inosuke`, `?debug` (fps), `?warm` (dengan `?test`: siapkan shader dan mesh seperti di game), `?fixed` (matikan resolusi dinamis), `?showcase` (tebing karst dan pohon persik di sekitar danau spawn).

## Isi dunia

- **Danau Langit dan teluk spawn**: air jernih, tebing granit, air terjun bertingkat, perahu, kabut.
- **Kota elf** di barat laut spawn: balai takhta, katedral, jembatan, dan **Pohon Dunia** raksasa.
- **Pegunungan** hasil simulasi erosi di utara dan barat; **gunung api** di pojok barat laut dengan kawah lava dan jalur pendakian.
- **Satu sistem sungai**: mata air Pohon Dunia → kota elf → Danau Langit → sungai utama dan air terjun → delta bercabang tiga → laut.
- **Desa Giok** (barat daya), **Kota Aldermoor** (barat, medieval, guild, menara penyihir ±118 m yang bisa dinaiki), **Pelabuhan Teluk Timur**, sawah dan ladang dengan irigasi, **Paviliun Tebing**, **Gua Kristal**.
- **Puncak Qingyun**, markas Sekte Pedang Qingyun: tebing berbentuk pedang setinggi 235 m di atas lautan awan, dengan taman Kaisar Pedang, kolam teratai, pohon bodhi emas, paviliun, rubah ekor sembilan, serigala bertanduk, dan naga roh. Masuk lewat portal mana pun; paling indah sekitar pukul 17.00 (`?t=17`).
- 9 portal, siklus siang–malam 16 menit, angin yang menggerakkan rumput dan pohon, suara alam prosedural.

## Struktur

```
src/
  main.ts            urutan load, game loop
  core/              assets, input (keyboard/mouse/touch), pipeline render, quality
  shaders/           fog, bayangan terrain, noise yang dipakai semua material
  world/             heightfield, terrain, water, sky, scatter (pohon), grass, litter (kerikil, daun
                     gugur), stones, elven, ambience, showcase, qingyun,
                     landmarks (bangunan), cave, effects, lights, backdrop, colliders
  player/            character (animasi), player (fisika), camera, persona (jurus, ekspresi, ucapan),
                     face, voice, trail (jejak tongkat)
  ui/                minimap, peta, jam, menu portal
public/assets/
  characters/        elf.glb, inosuke.glb
  models/architecture/  models/nature/  models/showcase/  models/qingyun/
  textures/          PBR: *_diff, *_nor, *_arm (AO, roughness, height)
  voice/             elf_voice.mp3, elf_lines.json (teks Jepang, romaji, Indonesia)
  terrain/           height, shadow, mask, farm, flow, layout.json
tests/               npm test: preset, terrain, aset
docs/ASSETS.md       daftar aset dan lisensi
android/, desktop/     pembungkus aplikasi
tools/               generator aset (Python/Blender) dan tes browser
```

## Aset

Daftar lengkap dan lisensi: [docs/ASSETS.md](docs/ASSETS.md). Tiga hal penting: `elf.glb` (CC BY 4.0) wajib atribusi, suaranya wajib kredit **VOICEVOX:九州そら**, dan karakter Inosuke milik Demon Slayer / Free Fire sehingga **jangan dipakai untuk rilis publik**.

Untuk mengganti aset dengan hasil unduhan (misalnya Poly Haven, CC0), timpa file dengan nama yang sama: tekstur ke `public/assets/textures/`, bangunan ke `public/assets/models/architecture/`, tanaman dan batu ke `public/assets/models/nature/`. Nama material di GLB harus tetap (`wood`, `stone`, `roof`, `leaf`, `bark`, `rock`, …).

## Mengubah dunia

```bash
pip install numpy scipy numba matplotlib pillow scikit-image bpy
```
```bash
python tools/terrain/generate.py public/assets/terrain --preview
```

Posisi sungai, desa, sawah, dan jalan ada di awal `tools/terrain/generate.py`; bangunan, portal, dan minimap mengikuti `layout.json` otomatis. Generator lain: `tools/textures/generate.py`, `tools/vegetation/generate.py`, `tools/blender/{architecture,medieval,elven,karst,peach}.py`. Karakter elf: `retarget.py` → `elf_repair.py` → `elf_moves.py` (pose kunci ada di `elf_choreography.py`). Suara: ubah `tools/voice/lines.json`, jalankan VOICEVOX Engine, lalu `python tools/voice/generate.py public/assets/voice`.

**Menyambung ke map benua berikutnya:** jalan benua keluar di tepi barat pada (-1012, -470). Tinggi terrain di tepi bisa dibaca dari baris/kolom terluar `height.bin` (uint16, 1024², rentang `hmin`–`hmax`) agar kedua map menyambung tanpa celah. `src/world/backdrop.ts` menggambar daratan sementara di luar batas dan dilepas saat map tetangga tersedia.

## GitHub Pages

Setiap push ke `main` menguji, mem-build, dan men-deploy lewat `.github/workflows/pages.yml` ke https://ancientlightelf.github.io/Three/. Syaratnya **Settings → Pages → Source: GitHub Actions**.

## Aplikasi Android, Windows, dan iPhone

Tiap push ke `main` juga membangun installer dan mengganti isi rilis [`unduhan`](https://github.com/AncientLightElf/Three/releases/tag/unduhan). Tautannya tetap dan dipakai tombol di layar loading. Semua versi bisa dimainkan offline.

| Platform | File | Sumber |
|---|---|---|
| Android 8+ | [APK](https://github.com/AncientLightElf/Three/releases/download/unduhan/immortal-cultivations-realm.apk) | `android/`: WebView yang memuat hasil `npm run build` |
| Windows 10+ (x64) | [installer .exe](https://github.com/AncientLightElf/Three/releases/download/unduhan/immortal-cultivations-realm-windows.exe) | `desktop/`: Electron |
| iPhone dan iPad | Safari → Bagikan → **Tambah ke Layar Utama** | `public/manifest.webmanifest`, `public/sw.js` (salinan offline) |

Aplikasi belum memakai sertifikat berbayar:

- **Windows:** SmartScreen memberi peringatan → **More info → Run anyway**.
- **iPhone:** Apple tidak mengizinkan file installer dibagikan lewat web; `.ipa` harus lewat TestFlight atau App Store dengan akun Apple Developer berbayar. Karena itu versi iPhone berupa web app di layar utama.
- **Android:** izinkan pemasangan dari browser. APK ditandatangani debug key baru di tiap build, jadi versi lama harus di-uninstall dulu. Supaya bisa update langsung, isi secret repo `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, dan `ANDROID_KEY_ALIAS`.

Build lokal, setelah `npm run build`:

```bash
cd android && ./gradlew assembleRelease
```

```bash
cd desktop && npm ci && npm run dist
```

## Tes

```bash
npm test
```
```bash
npm run build && npm run preview -- --port 4199
```
```bash
npm run check
```

Butuh Playwright. Menguji gerak, lompat, tabrakan, gua, jembatan, dermaga, renang, portal, peta, dan touch.

`node tools/check/views.mjs <url> <folder> <nama>` mengambil screenshot dari 4 titik tetap; tambahkan `TIME=1` untuk frame time, draw call, dan segitiga.
