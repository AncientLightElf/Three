# Daftar aset dan lisensi

Tidak ada aset berbayar. Aset baru harus CC0, MIT, atau dibuat oleh skrip di `tools/`, dan wajib dicatat di sini (`npm test` memeriksanya).

## Unggahan pemilik proyek

| Aset | Sumber | Lisensi | Perubahan |
|---|---|---|---|
| `elf` | "FENWILLOW", 6 / Atahan3D (Sketchfab) | CC BY 4.0, wajib atribusi | rig, retarget, jumlah poligon dan ukuran tekstur dikurangi; desain asli |
| `inosuke` | "Inosuke free fire original rig", rocklee.ff (Sketchfab) | CC BY 4.0 menurut pengunggah; karakternya milik Demon Slayer / Free Fire, **jangan dipakai untuk rilis publik** | retarget animasi |

Klip idle, walk, run, jump, fall, land di dalam kedua GLB: Mixamo lewat contoh three.js, ketentuan Mixamo berlaku.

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

Semua aset `showcase/` berdiri sendiri: GLB 2.0, tekstur PBR metallic-roughness tertanam, 1 unit = 1 m, Y ke atas, titik nol di tanah, LOD 0–2. `peach` membawa atribut `_WIND` (x bobot ayunan, y fase, z getar kelopak, w oklusi tajuk) untuk animasi angin. Tampil di game dengan `?showcase`.
