# Jade Spirit Valley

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
| C | tombol ganti | ganti karakter (elf / Inosuke) |
| Scroll | – | jarak kamera |
| M | tap minimap | peta dunia |
| T | tap jam | percepat waktu |
| Masuk ke portal | sama | pilih tujuan |

Parameter URL: `?q=low|medium|high`, `?t=17.6` (jam mulai), `?char=inosuke`, `?debug` (fps), `?fixed` (matikan resolusi dinamis).

## Isi dunia

- **Gunung api** di tengah (kawah lava, asap) dengan pegunungan di belakangnya. Jalur pendakian ke bibir kawah dan ke puncak.
- **Air**: mata air gunung api → Danau Langit dan Telaga Barat → dua sungai terpisah → air terjun 57 m → permukiman → laut. Sungai barat melewati Desa Giok; sungai timur bercabang menjadi delta persawahan.
- **Desa Giok** (barat daya): pagar keliling, gerbang, menara pengawas.
- **Kota Aldermoor** (barat laut): kota medieval, guild petualang, menara penyihir ±118 m yang tangganya bisa dinaiki.
- **Pelabuhan Teluk Timur** (timur): dermaga, kapal layar, perahu nelayan.
- **Sawah dan ladang** (tenggara) dengan kanal irigasi; **Paviliun Tebing**; **Gua Kristal** di tengah tebing.
- 7 portal, siklus siang–malam 16 menit, matahari terbenam di laut.

## Struktur

```
src/
  main.ts            urutan load, game loop
  core/              assets, input (keyboard/mouse/touch), pipeline render, quality
  shaders/           fog, bayangan terrain, noise yang dipakai semua material
  world/             heightfield, terrain, water, sky, scatter (pohon), grass, stones,
                     landmarks (bangunan), cave, effects, lights, backdrop, colliders
  player/            character (animasi), player (fisika), camera
  ui/                minimap, peta, jam, menu portal
public/assets/
  characters/        elf.glb, inosuke.glb
  models/architecture/  models/nature/
  textures/          PBR: *_diff, *_nor, *_arm (AO, roughness, height)
  terrain/           height, shadow, mask, farm, flow, layout.json
tools/               generator aset (Python/Blender) dan tes browser
```

## Aset

| Aset | Sumber | Lisensi |
|---|---|---|
| `elf.glb` | unggahan, "FENWILLOW" oleh 6 / Atahan3D (Sketchfab) | CC BY 4.0, wajib atribusi |
| `inosuke.glb` | unggahan, "Inosuke free fire original rig" oleh rocklee.ff (Sketchfab) | CC BY 4.0 menurut pengunggah, tetapi karakternya milik Demon Slayer / Free Fire: **jangan dipakai untuk rilis publik** |
| klip idle, walk, run, jump, fall, land | Mixamo lewat contoh three.js, di-retarget ke rig | ketentuan Mixamo |
| tekstur, terrain, vegetasi, batu, bangunan, kapal | dibuat oleh skrip di `tools/` | milik proyek |

Untuk mengganti aset dengan hasil unduhan (misalnya Poly Haven, CC0), timpa file dengan nama yang sama: tekstur ke `public/assets/textures/`, bangunan ke `public/assets/models/architecture/`, tanaman dan batu ke `public/assets/models/nature/`. Nama material di GLB harus tetap (`wood`, `stone`, `roof`, `leaf`, `bark`, `rock`, …).

## Mengubah dunia

```bash
pip install numpy scipy numba matplotlib pillow bpy
```
```bash
python tools/terrain/generate.py public/assets/terrain --preview
```

Posisi sungai, desa, sawah, dan jalan ada di awal `tools/terrain/generate.py`; bangunan, portal, dan minimap mengikuti `layout.json` otomatis. Generator lain: `tools/textures/generate.py`, `tools/vegetation/generate.py`, `tools/blender/{architecture,medieval}.py`.

**Menyambung ke map benua berikutnya:** jalan benua keluar di tepi barat pada (-1012, -470). Tinggi terrain di tepi bisa dibaca dari baris/kolom terluar `height.bin` (uint16, 1024², rentang `hmin`–`hmax`) agar kedua map menyambung tanpa celah. `src/world/backdrop.ts` menggambar daratan sementara di luar batas dan dilepas saat map tetangga tersedia.

## Tes

```bash
npm run build && npm run preview -- --port 4199
```
```bash
node tools/check/play.cjs http://localhost:4199/
```

Butuh Playwright. Menguji gerak, lompat, tabrakan, gua, jembatan, dermaga, renang, portal, peta, dan touch.
