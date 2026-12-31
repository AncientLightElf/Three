# Daftar aset dan lisensi

Tidak ada aset berbayar. Aset baru harus CC0, MIT, atau dibuat oleh skrip di `tools/`, dan wajib dicatat di sini (`npm test` memeriksanya).

## Unggahan pemilik proyek

| Aset | Sumber | Lisensi | Perubahan |
|---|---|---|---|
| `elf` | "FENWILLOW", 6 / Atahan3D (Sketchfab) | CC BY 4.0, wajib atribusi | rig, retarget, jumlah poligon dan ukuran tekstur dikurangi; desain asli. `elf_repair.py`: tangan kiri dilepas dari pinggul dan lubangnya ditutup, telapak kiri, sisi dalam lengan, lapisan jubah dan rambut dicat ulang, tongkat dibuat ulang sebagai mesh dengan bone sendiri, 8 bentuk mata dan 8 bentuk mulut. `elf_moves.py`: 11 gerakan (4 pukulan, jurus panjang, tarian, 5 ekspresi) dibuat sendiri dengan IK |
| `elf_voice`, `elf_lines` | suara sintetis **VOICEVOX:九州そら**, naskah sendiri | [ketentuan suara](https://zunko.jp/con_ongen_kiyaku.html): bebas dipakai termasuk komersial, **wajib mencantumkan "VOICEVOX:九州そら"** | 45 kalimat dari `tools/voice/elf.json`, satu MP3; aksen Kansai adalah perkiraan |
| `inosuke` | "Inosuke free fire original rig", rocklee.ff (Sketchfab) | CC BY 4.0 menurut pengunggah; karakternya milik Demon Slayer / Free Fire, **jangan dipakai untuk rilis publik** | retarget animasi; jurus cakar, raungan, dan pose menang dari `tools/blender/inosuke_moves.py` (gerakan sendiri) |
| `phoenix` | ["Phoenix Flame Dancer - Image to 3D - Snapshapy"](https://sketchfab.com/3d-models/phoenix-flame-dancer-image-to-3d-snapshapy-1266c374be19456eb747aec8fa246207), Lucia Eriksen (Sketchfab) | CC BY 4.0, wajib atribusi | 965k → 60k segitiga, rig 62 bone dengan rantai untuk rambut, rok, dan lengan baju (`phoenix_segment.py`, `phoenix_rig.py`), celana pendek dicat di bawah rok; 16 gerakan dibuat sendiri dengan IK (`phoenix_choreography.py`, `phoenix_moves.py`) |
| `phoenix_voice`, `phoenix_lines` | suara sintetis **VOICEVOX:中部つるぎ**, naskah sendiri | [ketentuan suara](https://zunko.jp/con_ongen_kiyaku.html): bebas dipakai termasuk komersial, **wajib mencantumkan "VOICEVOX:中部つるぎ"** | 38 kalimat dari `tools/voice/phoenix.json`, satu MP3 |

Klip idle, walk, run (Phoenix) serta idle, walk, run, jump, fall, land (elf, Inosuke): Mixamo lewat contoh three.js, ketentuan Mixamo berlaku.

## Dibuat oleh skrip (milik proyek)

| Generator | Aset |
|---|---|
| `tools/terrain/generate.py` | `height`, `shadow`, `mask`, `farm`, `flow`, `layout` |
| `tools/textures/generate.py` | `grass`, `forest`, `rock`, `gravel`, `path`, `sand`, `soil`, `cobble`, `wood`, `woodDark`, `plaster`, `roof`, `roofRed`, `stone`, `thatch`, `bark`, `cliff` (relief tebing skala besar) |
| `tools/vegetation/generate.py` | `foliage` (atlas daun), `pine_a`, `pine_b`, `conifer`, `broad`, `maple`, `palm`, `bamboo`, `bush`, `fern`, `rock_a`, `rock_b`, `rock_c` |
| `tools/blender/architecture.py` | `barn`, `bridge`, `fence`, `gate`, `house_a`, `house_b`, `lanternpost`, `pavilion`, `pier`, `tower`, `well`, `world_tree_tips` |
| `tools/blender/medieval.py` | `cargo`, `dock`, `fishing_boat`, `fountain`, `gatehouse`, `guild`, `med_a`, `med_b`, `med_c`, `portal`, `rowboat`, `ship`, `stall`, `wall`, `wizard_tower` |
| `tools/blender/elven.py` | `elven_bridge`, `elven_cathedral`, `elven_hall`, `elven_lamp`, `elven_plaza`, `elven_rail`, `elven_ring`, `elven_stair`, `elven_throne`, `elven_tower`, `world_tree` |
| `tools/check/shots.cjs` | `loading` (latar layar loading: render game, Danau Langit pukul 07:21) |
| `tools/blender/karst.py` | `karst_pillar_a`, `karst_pillar_b`, `karst_pillar_c`, `karst_wall` (modul 48 m, sambungan kiri–kanan mulus) |
| `tools/blender/peach.py` | `peach` (pohon persik mekar, 2 material: `bark` dan `blossom`) |
| `tools/blender/sword.py` | `qingyun_sword` (tebing berbentuk pedang, LOD 0–2, 24k/6,5k/1,5k segitiga) |
| `tools/blender/flora.py` | `qingyun_bodhi`, `qingyun_willow`, `qingyun_plants`, `qingyun_foliage` (atlas daun dan bunga) |
| `tools/blender/qingyun.py` | `qingyun_garden` (tanah, jalan batu, kolam, teratai, koi, naga roh), `qingyun_peaks`, `qingyun` (tata letak taman) |
| `tools/blender/qingyun_props.py` | `qingyun_pavilion`, `qingyun_bridge`, `qingyun_lantern`, `qingyun_stele`, `qingyun_table`, `qingyun_blade` |

## Diambil dari repo lain milik pemilik proyek

| Aset | Sumber | Lisensi | Perubahan |
|---|---|---|---|
| `horse` | "Horse" oleh MAXDESIGN-3D (Sketchfab), lewat repo `AF` | CC BY 4.0, wajib atribusi | tidak diubah dari `AF` (dikompres, klip dipilih di sana) |
| `stag`, `wolf`, `monitor`, `roc`, `lion`, `pup`, `lizard`, `crane` | `xiuxian-clay-models` oleh gaojing-ops (GitHub), lewat repo `AF` | CC BY 4.0, wajib atribusi | tidak diubah dari `AF` (rangka, animasi, dan kompresi dibuat di sana); thumbnail `.webp` dirender dari modelnya |
| `crafting` | lembar ikon item dari repo `AF` milik pemilik game (`portraits/items.webp`), dirender dari model prosedural di sana | milik sendiri | tidak diubah |
| `qingyun_emperor` | `hero-azure` dari repo `xianxia` | **asal dan lisensi tidak tercatat di repo sumber; pastikan sebelum rilis publik** | pose duduk, jubah dan rambut baru (`tools/blender/actors.py`) |
| `qingyun_crane` | bangau dari repo `xianxia` | sama seperti di atas | tidak diubah |
| `qingyun_fox`, `qingyun_wolf` | rubah dan serigala dari repo `3d` (dibuat skrip) | milik proyek; animasi asal Quaternius CC0 tidak dipakai | pose rebah, sembilan ekor, tanduk, surai, kalung (`tools/blender/actors.py`) |

Semua aset `showcase/` berdiri sendiri: GLB 2.0, tekstur PBR metallic-roughness tertanam, 1 unit = 1 m, Y ke atas, titik nol di tanah, LOD 0–2. `peach` membawa atribut `_WIND` (x bobot ayunan, y fase, z getar kelopak, w oklusi tajuk) untuk animasi angin. Tampil di game dengan `?showcase`.
