import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { leafShading, WIND_GLSL, type Assets } from '../core/assets';
import { G, NOISE_GLSL, patch } from '../shaders/globals';
import type { Colliders } from './colliders';
import type { Heightfield } from './heightfield';
import type { SurfaceSet } from './surfaces';

type Place = [name: string, x: number, z: number, turn: number, scale: number, sink: number];

/** Karst pillars across the lake and blossom trees at the cove, opt-in with ?showcase so the default skyline stays as it is. */
export async function showcase(scene: THREE.Scene, hf: Heightfield, a: Assets, surf: SurfaceSet, leaf: THREE.Material, colliders: Colliders, lod: number) {
  const [sx, sz] = hf.layout.spawn, [lx, lz, rx, rz] = hf.layout.lakes[0], list: Place[] = [
    ['peach', sx + 7.5, sz - 5, 2.9, 0.95, 0], ['peach', sx + 16, sz + 5, 0.6, 1.05, 0], ['peach', sx - 9, sz + 4, 4.6, 0.85, 0],
    ['karst_pillar_a', lx - 40, lz - rz * 0.92, 0.3, 1.05, 3], ['karst_pillar_c', lx + 34, lz - rz * 1.12, 2.2, 1.1, 3], ['karst_pillar_b', lx + 2, lz - rz * 0.72, 1.1, 0.85, 3],
    ['karst_pillar_b', lx + rx * 0.62, lz - rz * 0.95, 4.0, 1.15, 3], ['karst_pillar_a', lx + rx * 0.86, lz - rz * 1.2, 5.2, 1.2, 3], ['karst_pillar_b', lx - rx * 0.62, lz - rz * 0.9, 2.6, 1, 3], ['karst_pillar_c', lx - rx * 0.8, lz - rz * 1.25, 0.8, 1.25, 3],
    ...[-1.5, -0.5, 0.5, 1.5].map((k): Place => ['karst_wall', lx + k * 48 * 1.15 - 20, lz - rz * 1.55, 0, 1.15, 6]),
  ];
  const RANGE: Record<string, [number, number]> = { peach: [16, 55], karst: [110, 340] };
  const mats = new Map<string, THREE.Material>();
  const levels = async (name: string) => Promise.all([0, 1, 2].map((l) => a.model(`models/showcase/${name}_lod${l}`)));
  const loaded = new Map(await Promise.all([...new Set(list.map((p) => p[0]))].map(async (n) => [n, await levels(n)] as const)));

  const pine = await a.parts('models/nature/pine_b_lod1'), grown: Record<string, THREE.BufferGeometry[]> = { leaf: [], bark: [] }, ray = new THREE.Raycaster(), hash = (i: number) => { const v = Math.sin(i * 91.7) * 43758.5; return v - Math.floor(v); };

  for (const [name, x, z, turn, scale, sink] of list) {
    const r = RANGE[name.split('_')[0]], o = new THREE.LOD(), y = hf.height(x, z);
    loaded.get(name)!.forEach((g, l) => {
      const m = g.scene.clone();
      m.traverse((c) => {
        if (!(c instanceof THREE.Mesh)) return;
        c.castShadow = l < 2; c.receiveShadow = true;
        const src = c.material as THREE.MeshStandardMaterial, key = `${name}${l}${src.name}`;
        c.material = mats.get(key) ?? mats.set(key, src.name === 'karst' ? sandstone(src, surf) : src.name === 'blossom' ? petals(src) : src).get(key)!;
      });
      o.addLevel(m, l ? r[l - 1] * lod * scale : 0, 0.06);
    });
    o.position.set(x, y - sink, z); o.rotation.y = turn; o.scale.setScalar(scale); o.updateMatrixWorld();
    scene.add(o);
    // pines rooted on summits and ledges
    if (name !== 'peach') for (let i = 0, w = name === 'karst_wall' ? 24 : 17; i < 34; i++) {
      const s = i + x * 7, p = new THREE.Vector3((hash(s) * 2 - 1) * w, 400, (hash(s + 0.5) * 2 - 1) * 13).applyMatrix4(o.matrixWorld);
      ray.set(p, _down);
      const hit = ray.intersectObject(o.levels[1].object, true)[0];
      if (!hit || hit.point.y < y + 14 || hit.normal!.y < 0.55) continue;
      const size = (0.32 + 0.42 * hash(s + 0.2)) * scale, m = new THREE.Matrix4().compose(hit.point.setY(hit.point.y - 0.5), new THREE.Quaternion().setFromAxisAngle(_down, hash(s + 0.7) * 6.28), new THREE.Vector3().setScalar(size));
      for (const [k, g] of pine) grown[k].push(g.clone().applyMatrix4(m));
    }
    if (name === 'peach') colliders.addTrunk(x, z, y, 0.42 * scale, 2);
    else if (name !== 'karst_wall') for (let i = 0; i < 9; i++) { const d = i ? 7 * scale : 0, t = i * 0.785; colliders.addTrunk(x + Math.cos(t) * d, z + Math.sin(t) * d, y - 9, 3.4 * scale, 40); }
  }
  for (const [k, mat] of [['leaf', leaf], ['bark', a.materials.bark]] as const) if (grown[k].length) { const m = new THREE.Mesh(mergeGeometries(grown[k]), mat); m.receiveShadow = true; scene.add(m); }
}

const _down = new THREE.Vector3(0, -1, 0);

/** baked set plus tiling grain, which the 6 cm texels cannot hold up close */
const sandstone = (m: THREE.MeshStandardMaterial, s: SurfaceSet) => patch(m, 'karst', (sh) => {
  Object.assign(sh.uniforms, s.uniforms);
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', `#include <common>\n${NOISE_GLSL}\n${s.glsl}`)
    .replace('#include <map_fragment>', /* glsl */ `#include <map_fragment>
      float dist = length(vJadeW - cameraPosition), grain = 1. - smoothstep(30., 90., dist); vec3 gN = vec3(0.);
      if (grain > 0.) { surfInit(vJadeW); vec3 fN = normalize(cross(dFdx(vJadeW), dFdy(vJadeW))); Surf D = surfTri(L_ROCK, vJadeW, fN, dist, 1.4); diffuseColor.rgb *= mix(1., clamp(dot(D.col, vec3(.333)) * 4.4, .55, 1.5), grain * .75); gN = (D.n - fN) * grain; }`)
    .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + (viewMatrix * vec4(gN, 0.)).xyz * .7);');
});

const petals = (m: THREE.MeshStandardMaterial) => {
  m.alphaToCoverage = true; m.normalMap = null; // leaf shading works on soft canopy normals
  return patch(m, 'blossom', (sh) => {
    sh.uniforms.uWind = G.uWind;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec4 _wind; uniform float uTime; varying float vOcc;\n${WIND_GLSL}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vOcc = _wind.w; vec3 root = (modelMatrix * vec4(position, 1.)).xyz;
        transformed += transpose(mat3(modelMatrix)) * (jadeWind(root + _wind.y * 3., _wind.x * .55) + vec3(sin(uTime * 5.3 + _wind.y * 40.), cos(uTime * 4.7 + _wind.y * 31.), sin(uTime * 6.1 + _wind.y * 17.)) * .012 * _wind.z);`);
    sh.fragmentShader = leafShading(sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vOcc;')
      .replace('#include <map_fragment>', '#include <map_fragment>\nfloat leafOcc = vOcc;'))
      .replace('vec3(1.0, 1.0, .5) * directional', 'vec3(1., .82, .88) * directional');
  });
};
