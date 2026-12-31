# Xian Xia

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
| Klik kiri / J | tombol pedang besar | serang, tekan berulang untuk 4 jurus beruntun |
| Klik kanan / F | tombol yin-yang | jurus pertama: Spirit Art (elf), Wild Rampage (Inosuke), Phoenix Dance (Phoenix) |
| H, Y, U | tiga tombol di sekitar serangan | jurus lain milik Phoenix: Flame Phoenix, Fire Lotus, Meteor Rain |
| tahan serangan | tahan tombol pedang | Phoenix: Unlimited Kick terus selama ditahan (setelah pukulan, tendangan, sapuan, dan salto) |
| 1–6 | menu wajah | emote sesuai hero; Dance berhenti kalau ditekan lagi |
| B / I | ikon backpack | bag: item, equipment, status, dan preview hero |
| (klik saat kursor bebas) | slot bulat di bawah | pakai item langsung |
| (klik saat kursor bebas) | ikon rumah / gear | kembali ke lobby / pengaturan |
| E | menu wajah | ngobrol sesuai waktu dan tempat |
| P | tombol orang | party |
| V | tombol mic | mikrofon party hidup/mati |
| Scroll | – | jarak kamera |
| Shift | tombol lari (sekali tekan tetap lari) | lari |
| R | ikon kuda | naik/turun mount; di air dalam otomatis berganti ke mount air |
| X | ikon sayap | mount terbang; Jump = naik lebih tinggi |
| G | ikon tapak | panggil/istirahatkan pet |
| Q / O / K | ikon di bawah nama | quest / shop / info |
| Z | ikon palu dan obeng | Tools & Equipment: crafting |
| M | tap minimap | peta dunia; tap peta untuk memasang penanda arah, tap lagi untuk menghapus |
| T | tap jam | percepat waktu |
| N | – | suara hidup / mati |
| Masuk ke portal | sama | pilih tujuan |

Grafis dipilih di layar loading (Low, Medium, High, Ultra) dan diingat. Awalnya High di semua perangkat, dan turun ke Low kalau game dua kali berturut-turut ditutup paksa oleh sistem. Resolusi HP naik sampai 2x ukuran CSS dan turun sendiri kalau fps di bawah 32.

Parameter URL: `?q=low|medium|high|ultra`, `?t=17.6` (jam mulai), `?char=inosuke` atau `?char=phoenix`, `?debug` (fps), `?warm` (dengan `?test`: siapkan shader dan mesh seperti di game), `?fixed` (matikan resolusi dinamis), `?showcase` (tebing karst dan pohon persik di sekitar danau spawn).

## Isi dunia

- **Sky Lake dan teluk spawn**: air jernih, tebing granit, air terjun bertingkat, perahu, kabut.
- **Kota elf** di barat laut spawn: balai takhta, katedral, jembatan, dan **Pohon Dunia** raksasa.
- **Pegunungan** hasil simulasi erosi di utara dan barat; **gunung api** di pojok barat laut dengan kawah lava dan jalur pendakian.
- **Satu sistem sungai**: mata air Pohon Dunia → kota elf → Sky Lake → sungai utama dan air terjun → delta bercabang tiga → laut.
- **Jade Village** (barat daya), **Aldermoor** (barat, medieval, guild, menara penyihir ±118 m yang bisa dinaiki), **East Bay Harbor**, sawah dan ladang dengan irigasi, **Cliff Pavilion**, **Crystal Cave**.
- **Qingyun Peak**, markas Sekte Pedang Qingyun: tebing berbentuk pedang setinggi 235 m di atas lautan awan, dengan taman Kaisar Pedang, kolam teratai, pohon bodhi emas, paviliun, rubah ekor sembilan, serigala bertanduk, dan naga roh. Masuk lewat portal mana pun; paling indah sekitar pukul 17.00 (`?t=17`).
- **Spirit Blossom** bercahaya di sekitar spawn dan semua portal: dilewati untuk diambil, tumbuh lagi setelah 4 menit, kadang berisi pill, bulu bangau, kembang api, atau scroll.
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
  net/party.ts       party: koneksi antar pemain, posisi, suara
  heroes/            satu file per hero: elf.ts, inosuke.ts, phoenix.ts (jurus, emote, efek, dialog); kit.ts (tipe),
                     actor.ts (menjalankan kit), trail.ts (jejak senjata)
  fx/                spells.ts: semua efek dalam 2 draw call
  game/              inventory, journey (quest, EXP, gold, mount, pet), craft (resep, fasilitas, hasil tebang dan tambang)
  player/            character (animasi), sway (rambut dan kain), player (fisika), camera, face, voice
  style.css          Tailwind CSS 4: warna, varian, dan komponen UI bersama
  ui/                lobby, HUD (minimap, ring status, hotbar), peta, menu portal, bag
public/assets/
  heroes/elf/        elf.glb, elf_voice.mp3, elf_lines.json (teks Jepang, romaji, Inggris)
  heroes/inosuke/    inosuke.glb
  heroes/phoenix/    phoenix.glb, phoenix_voice.mp3, phoenix_lines.json
  models/architecture/  models/nature/  models/showcase/  models/qingyun/
  textures/          PBR: *_diff, *_nor, *_arm (AO, roughness, height)
  terrain/           height, shadow, mask, farm, flow, layout.json
tests/               npm test: preset, terrain, aset
server/Code.gs         database akun (Google Apps Script)
docs/ASSETS.md       daftar aset dan lisensi
android/             pembungkus aplikasi
tools/               generator aset (Python/Blender) dan tes browser
```

## Aset

Daftar lengkap dan lisensi: [docs/ASSETS.md](docs/ASSETS.md). Tiga hal penting: `elf.glb` dan `phoenix.glb` (CC BY 4.0) wajib atribusi, suaranya wajib kredit **VOICEVOX:九州そら** dan **VOICEVOX:中部つるぎ**, dan karakter Inosuke milik Demon Slayer / Free Fire sehingga **jangan dipakai untuk rilis publik**.

Untuk mengganti aset dengan hasil unduhan (misalnya Poly Haven, CC0), timpa file dengan nama yang sama: tekstur ke `public/assets/textures/`, bangunan ke `public/assets/models/architecture/`, tanaman dan batu ke `public/assets/models/nature/`. Nama material di GLB harus tetap (`wood`, `stone`, `roof`, `leaf`, `bark`, `rock`, …).

## Mengubah dunia

```bash
pip install numpy scipy numba matplotlib pillow scikit-image bpy
```
```bash
python tools/terrain/generate.py public/assets/terrain --preview
```

Posisi sungai, desa, sawah, dan jalan ada di awal `tools/terrain/generate.py`; bangunan, portal, dan minimap mengikuti `layout.json` otomatis. Generator lain: `tools/textures/generate.py`, `tools/vegetation/generate.py`, `tools/blender/{architecture,medieval,elven,karst,peach}.py`. Karakter elf: `retarget.py` → `elf_repair.py` → `elf_moves.py` (pose kunci ada di `elf_choreography.py`). Suara: ubah `tools/voice/lines.json`, jalankan VOICEVOX Engine, lalu `python tools/voice/generate.py public/assets/heroes/elf`. Jurus Inosuke: `inosuke_moves.py`.

**Menambah hero:** taruh `public/assets/heroes/<id>/<id>.glb`, buat `src/heroes/<id>.ts` yang mengekspor `Kit`, lalu tambahkan ke `KITS` di `src/main.ts`.

**Menyambung ke map benua berikutnya:** jalan benua keluar di tepi barat pada (-1012, -470). Tinggi terrain di tepi bisa dibaca dari baris/kolom terluar `height.bin` (uint16, 1024², rentang `hmin`–`hmax`) agar kedua map menyambung tanpa celah. `src/world/backdrop.ts` menggambar daratan sementara di luar batas dan dilepas saat map tetangga tersedia.

## GitHub Pages

Setiap push ke `main` menguji, mem-build, dan men-deploy lewat `.github/workflows/pages.yml` ke https://ancientlightelf.github.io/Three/. Syaratnya **Settings → Pages → Source: GitHub Actions**.

## Aplikasi Android dan iPhone

Tiap push ke `main` juga membangun APK dan mengganti isi rilis [`unduhan`](https://github.com/AncientLightElf/Three/releases/tag/unduhan). Tautannya tetap dan dipakai tombol di layar loading. Keduanya bisa dimainkan offline.

| Platform | File | Sumber |
|---|---|---|
| Android 8+ | [APK](https://github.com/AncientLightElf/Three/releases/download/unduhan/xian-xia.apk) | `android/`: WebView yang memuat hasil `npm run build` |
| iPhone dan iPad | Safari → Bagikan → **Tambah ke Layar Utama** | `public/manifest.webmanifest`, `public/sw.js` (salinan offline) |

Aplikasi belum memakai sertifikat berbayar:

- **iPhone:** Apple tidak mengizinkan file installer dibagikan lewat web; `.ipa` harus lewat TestFlight atau App Store dengan akun Apple Developer berbayar. Karena itu versi iPhone berupa web app di layar utama.
- **Android:** izinkan pemasangan dari browser. APK ditandatangani debug key baru di tiap build, jadi versi lama harus di-uninstall dulu. Supaya bisa update langsung, isi secret repo `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, dan `ANDROID_KEY_ALIAS`.

Build lokal, setelah `npm run build`:

```bash
cd android && ./gradlew assembleRelease
```

## Akun dan database

Pemain mendaftar dengan username dan password di layar loading (email dan tanggal lahir opsional). Yang disimpan di spreadsheet: login terakhir, koordinat terakhir, tempat yang sudah di-unlock (pernah didatangi), equipment, title, point, Lv, Exp, dan Gold.

**Satu akun, satu hero.** Pilihan pertama gratis, ganti hero 100.000 gold (dipotong di game, `CHANGE` di `src/ui/lobby.ts`). Hero tiap akun disimpan di Script Properties (`hero <UID>`), bukan di sheet, sehingga sama di semua perangkat. Server versi lama tetap jalan, tetapi pilihan hero hanya tersimpan di perangkat. Isi tas dan hero terakhir disimpan di perangkat pemain. Panel di kiri atas layar menampilkan username, LV, title, HP, MP, Hungry, Thirsty, EXP, Gold, dan Point; HP, MP, Hungry, dan Thirsty hanya ada di game (`VITALS` di `src/ui/hud.ts`). Tanpa akun game tetap jalan seperti biasa, dan progres saat offline dikirim pada kunjungan berikutnya.

Game tidak menyentuh spreadsheet, hanya bicara dengan `server/Code.gs` (Google Apps Script yang menempel di spreadsheet). Selama `api` di `public/account.json` kosong, tombol Register dan Log in tidak muncul.

1. **Spreadsheet → Share → General access: Restricted.** Script tetap bisa menulis karena berjalan sebagai pemilik sheet.
2. Spreadsheet → **Extensions → Apps Script**, tempel isi `server/Code.gs`, simpan.
3. Pilih fungsi `setup`, tekan **Run** sekali, beri izin. Kolom di tab `Db_` dicari lewat judulnya, jadi urutannya bebas dan boleh ditambah. Yang wajib ada: `UID`, `Uname`, `Upassword`, `LastLogin`, `MapLocations`, `UnlockMap`; yang kurang ditambah otomatis di kanan.
4. **Deploy → New deployment → Web app**, Execute as **Me**, Who has access **Anyone**. Salin URL yang berakhiran `/exec`; kalau dibuka di browser harus tampil `Xian Xia account server is running.`
5. Isi `public/account.json`: `{ "api": "https://script.google.com/macros/s/…/exec" }`. URL ini bukan rahasia.

`Upassword` berisi hash bergaram, bukan password. Hash itu bergantung pada Script property `SECRET` yang dibuat `setup`: kalau dihapus atau diganti, semua pemain tidak bisa login lagi. Jangan ubah `Uname` dari sheet, karena ikut dipakai untuk memeriksa password. Belum ada fitur lupa password.

Game hanya bisa mengubah `MapLocations` dan `UnlockMap`. Stat, `Gold`, `Equipment`, dan `PayEquipt` (dipisah koma) hanya bisa diubah dari spreadsheet atau dari `Code.gs`. Koordinat dan isi tas berasal dari perangkat pemain, jadi pemain yang paham teknis bisa memalsukannya: jangan perlakukan isi tas sebagai barang berbayar.

Kalau `Code.gs` berubah: **Deploy → Manage deployments → Edit → New version**, URL-nya tetap.

## Main bareng dan voice chat

Butuh akun dan `api` yang sudah terisi (bagian di atas). Semua pemain yang login dan masuk game **otomatis bertemu**, tanpa kode: saling melihat hero, gerakan, jurus, dan nama, juga tampil sebagai titik hijau di minimap dan peta. Satu dunia berisi 12 orang (`SEATS` di `server/Code.gs`), orang berikutnya masuk dunia lain. Tombol orang di bawah nama pemain (atau `P`) membuka daftar yang online, jaraknya, dan **Go to**; pertemuan otomatis bisa dimatikan di sana.

| Mic (`V` atau tombol mic) | Siapa yang mendengar |
| --- | --- |
| Off | tidak ada, mikrofon dilepas |
| Nearby | pemain dalam jarak 50 m, makin jauh makin pelan (`NEAR` di `src/net/party.ts`) |
| Everybody | semua pemain di dunia yang sama |

`Code.gs` hanya mempertemukan pemain. Posisi dan suara dikirim langsung antar pemain (WebRTC, terenkripsi), jadi pemain di dunia yang sama bisa mengetahui alamat IP satu sama lain. Untuk menemukan alamat publiknya, game memakai server STUN Google.

Sebagian jaringan seluler dan kantor memblokir koneksi langsung. Setelah 14 detik posisi dikirim lewat `Code.gs`: pemain tetap terlihat tapi terlambat beberapa detik, tanpa suara (`slow connection` di panel). Solusi penuhnya server TURN, ditambahkan di `public/account.json`: `{ "api": "…", "ice": [{ "urls": "stun:stun.l.google.com:19302" }, { "urls": "turn:…", "username": "…", "credential": "…" }] }`. File itu publik, jadi pakai kredensial yang dibatasi kuotanya.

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

Butuh Playwright. Menguji gerak, lompat, tabrakan, gua, jembatan, dermaga, renang, portal, peta, jurus semua hero, tas, penanda arah, dan touch.

`node tools/check/account.mjs <url>` menguji login, simpan, offline, dan keluar dengan `Code.gs` yang dijalankan di memori.

`node tools/check/party.mjs <url>` menguji party dengan tiga browser: bertemu, saling melihat, suara 50 m, keluar.

`node tools/check/views.mjs <url> <folder> <nama>` mengambil screenshot dari 4 titik tetap; tambahkan `TIME=1` untuk frame time, draw call, dan segitiga.
