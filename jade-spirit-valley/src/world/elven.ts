import * as THREE from 'three';
import type { Assets } from '../core/assets';
import type { Heightfield } from './heightfield';
import type { Landmarks, Site } from './landmarks';

const rnd = (n: number) => { const v = Math.sin(n * 57.31 + 11.7) * 43758.5453; return v - Math.floor(v); };

/** City at the foot of the World Tree: plaza, galleries, bridge, grand stair, palace and throne hall. */
export async function elvenCity(scene: THREE.Scene, hf: Heightfield, a: Assets, marks: Landmarks, leaf: THREE.Material, site: () => Site, finish: (s: Site) => void) {
  const [tx, cy, terr, tz] = hf.layout.elven, city = site(), palace = site(), jobs: Promise<void>[] = [], y = (x: number, z: number) => hf.height(x, z);
  const light = (x: number, h: number, z: number, p = 18) => marks.lamps.push({ p: new THREE.Vector3(x, h, z), color: 0xffb468, power: p });

  jobs.push(palace.put('world_tree', tx, terr + 26, tz), palace.put('elven_cathedral', tx, terr + 0.1, tz + 74), palace.put('elven_stair', tx, cy, -150));
  light(tx, terr + 5, tz + 84, 60);
  marks.clear.push([tx, tz, 52], [tx, tz + 74, 40], [tx, -190, 18], [tx, -210, 18], [tx, -168, 18]);

  jobs.push(city.put('elven_plaza', 0, cy + 0.16, -92), city.put('elven_throne', -106, cy + 0.12, -84, Math.PI / 2), city.put('elven_bridge', 92, cy + 0.05, -92, Math.PI / 2));
  for (const [x, z] of [[-106, -84], [-92, -84], [-120, -84]]) marks.clear.push([x, z, 28]);
  for (const [dx, dz] of [[-8, -7], [-8, 7], [8, 0]]) light(-106 + dx, cy + 8, -84 + dz, 44);
  marks.clear.push([0, -92, 22], [92, -92, 20], [0, -128, 14]);
  for (const [x, z, w] of [[-52, -128, Math.PI / 2], [-50, -52, Math.PI / 2], [136, -112, -Math.PI / 2], [138, -70, -Math.PI / 2]]) {
    jobs.push(city.put('elven_hall', x, y(x, z) + 0.05, z, w, 1, true, { plaster: 'paving' })); marks.clear.push([x, z - 8, 12], [x, z + 8, 12], [x, z, 12]);
    for (const d of [-7, 7]) light(x + Math.sign(w) * 7, cy + 3.8, z + d, 26);
  }
  for (const [x, z] of [[-24, -142], [24, -142], [58, -146], [-74, -152], [112, -140]]) { jobs.push(city.put('elven_tower', x, y(x, z), z, rnd(x) * 6)); marks.clear.push([x, z, 6]); }
  // quays along the brook
  const brook = hf.layout.channels[hf.layout.channels.length - 1];
  for (let i = 1; i < brook.x.length - 6; i++) {
    const x = brook.x[i], z = brook.z[i], dx = brook.x[i + 1] - x, dz = brook.z[i + 1] - z, l = Math.hypot(dx, dz);
    if (z < -162 || z > -48) continue;
    for (const s of [-1, 1]) for (let t = 0; t < l; t += 3) {
      const px = x + (dx * t) / l - (dz / l) * s * 11, pz = z + (dz * t) / l + (dx / l) * s * 11;
      if (Math.abs(pz + 92) > 5 && dz > 0) jobs.push(city.put('elven_rail', px, y(px, pz) - 0.08, pz, Math.atan2(dx, dz) + Math.PI / 2));
    }
  }
  for (const [x, z, w] of [[-14, -116, 0], [14, -116, 0], [-21, -80, 1.6], [21, -80, -1.6], [-14, -70, 3], [14, -70, 3], [72, -84, 1.6], [72, -100, 1.6], [112, -84, -1.6], [112, -100, -1.6], [-24, -44, 2.6], [30, -40, 3.4], [-76, -70, 1.6], [-76, -98, 1.6]]) {
    jobs.push(city.put('elven_lamp', x, y(x, z), z, w)); light(x + Math.sin(w), y(x, z) + 2.6, z + Math.cos(w));
  }
  // galleries high in the city trees
  for (const [x, z, h] of CITY_TREES.map(([p, q, s]) => [p, q, s * 5.2])) { jobs.push(city.put('elven_ring', x, y(x, z) + h, z, rnd(x) * 6)); light(x, y(x, z) + h - 1, z + 4.5, 24); marks.clear.push([x, z, 5]); }
  const tips = fetch(`${import.meta.env.BASE_URL}assets/models/architecture/world_tree_tips.json`).then((r) => r.json() as Promise<[number, number, number][]>);
  await Promise.all(jobs);
  finish(city); finish(palace);

  // crown of the World Tree: overlapping leaf clumps around every bough
  const clump = (await a.parts('models/nature/bush')).get('leaf')!, pts = await tips, per = 10, m = new THREE.InstancedMesh(clump, leaf, pts.length * per), o = new THREE.Object3D();
  pts.forEach((p, i) => { for (let k = 0; k < per; k++) {
    const id = k * pts.length + i, r = 16 * Math.cbrt(rnd(id)), t = rnd(id + 0.3) * 6.283, u = rnd(id + 0.6) * 2 - 1, s = Math.sqrt(1 - u * u);
    o.position.set(tx + p[0] + Math.cos(t) * s * r, terr + 26 + p[1] + u * r * 0.55 + 1, tz + p[2] + Math.sin(t) * s * r); o.rotation.set(rnd(id + 0.1) - 0.5, rnd(id + 0.2) * 6.283, rnd(id + 0.4) - 0.5); o.scale.setScalar(6.5 + 4.5 * rnd(id + 0.8)); o.updateMatrix(); m.setMatrixAt(id, o.matrix);
  } });
  m.computeBoundingSphere(); m.receiveShadow = true;
  scene.add(m); marks.crown = { m, full: m.count };

  // foliage over the boughs of the throne hall and ivy on its trunks
  const hall: [number, number, number, number][] = [];
  for (const [d, n] of [[13, 34], [-4, 34]]) for (let i = 0; i < n; i++) { const t = i / (n - 1) * 2 - 1; hall.push([d + (rnd(i + d) - 0.5) * 5, 24.5 - 5.5 * t * t + rnd(i) * 2.5, t * 14 + (rnd(i + 5) - 0.5) * 2, 1.7 + rnd(i + 2) * 1.5]); }
  for (let i = 0; i < 60; i++) { const s = i % 2 ? 1 : -1, t = rnd(i + 9); hall.push([4.5 - 17 * t, 19 + 5 * Math.sin(t * Math.PI) + rnd(i) * 2, s * (13.2 + rnd(i + 3) * 3), 1.6 + rnd(i + 4) * 1.6]); }
  for (let i = 0; i < 50; i++) { const s = i % 2 ? 1 : -1, u = rnd(i + 21); hall.push([-19 - u * 4, 19 + rnd(i + 6) * 8, s * (3 + 11 * rnd(i + 8)), 1.8 + 1.7 * u]); }
  const ivy = new THREE.InstancedMesh(clump, leaf, hall.length);
  hall.forEach(([dx, dy, dz, sc], i) => { o.position.set(-106 + dx, cy + dy, -84 + dz); o.rotation.set(0, rnd(i) * 6.283, 0); o.scale.setScalar(sc); o.updateMatrix(); ivy.setMatrixAt(i, o.matrix); });
  ivy.computeBoundingSphere(); ivy.receiveShadow = ivy.castShadow = true; scene.add(ivy);
}

/** x, z, scale of the giant trees that carry galleries */
export const CITY_TREES: [number, number, number][] = [[-34, -100, 2.1], [40, -132, 2.0], [46, -56, 1.8], [118, -128, 1.9], [-26, -62, 1.7]];
