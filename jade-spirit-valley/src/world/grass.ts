import * as THREE from 'three';
import { leafShading, WIND_GLSL } from '../core/assets';
import type { Quality } from '../core/quality';
import { G, NOISE_GLSL, patch } from '../shaders/globals';
import type { Heightfield } from './heightfield';

/** Camera-following tufts placed in the vertex shader: grass, flowers, reeds, rice, wheat and cabbage follow the baked masks. */
export class Grass {
  private rings: { mesh: THREE.Mesh; cam: { value: THREE.Vector2 } }[] = [];

  constructor(scene: THREE.Scene, private hf: Heightfield, atlas: THREE.Texture, q: Quality) {
    const reach = 60 * Math.sqrt(q.lod);
    this.ring(scene, atlas, q.grass[0], reach, 0, 1, q.msaa > 0);
    this.ring(scene, atlas, q.grass[1], reach * 2.5, reach * 0.42, 2.1, q.msaa > 0);
  }

  update(cam: THREE.Vector3) { for (const r of this.rings) r.cam.value.set(cam.x, cam.z); }

  private ring(scene: THREE.Scene, map: THREE.Texture, count: number, radius: number, inner: number, size: number, msaa: boolean) {
    const g = new THREE.InstancedBufferGeometry(), pos: number[] = [], idx: number[] = [];
    // x: -1..1 across, y: 0..1 up, z: card index
    const seg = inner ? 1 : 2;
    for (let c = 0; c < 2; c++) for (let k = 0; k <= seg; k++) for (const x of [-1, 1]) pos.push(x, k / seg, c);
    for (let c = 0; c < 2; c++) for (let k = 0; k < seg; k++) { const o = c * (seg + 1) * 2 + k * 2; idx.push(o, o + 1, o + 3, o, o + 3, o + 2); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((pos.length / 3) * 2).fill(0), 2));
    g.setIndex(idx);
    const off = new Float32Array(count * 4), side = Math.ceil(Math.sqrt(count));
    for (let i = 0; i < count; i++) off.set([((i % side) + Math.random()) / side, (Math.floor(i / side) + Math.random()) / side, Math.random(), Math.random()], i * 4);
    g.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 4));
    g.instanceCount = count;
    const cam = { value: new THREE.Vector2() };
    const mat = new THREE.MeshStandardMaterial({ map, alphaTest: msaa ? 0.25 : 0.4, alphaToCoverage: msaa, side: THREE.DoubleSide, roughness: 0.8 });
    patch(mat, `grass${size}${msaa}`, (s) => {
      Object.assign(s.uniforms, {
        uCam: cam, uRad: { value: new THREE.Vector3(radius, inner, size) }, uNormalTex: { value: this.hf.normalTex }, uPaddyTex: { value: this.hf.paddyTex }, uFlowTex: { value: this.hf.flowTex }, uWind: G.uWind, uMouth: { value: new THREE.Vector4(...this.hf.layout.cave) },
      });
      s.vertexShader = s.vertexShader
        .replace('#include <common>', /* glsl */ `#include <common>
          attribute vec4 aOff; uniform vec2 uCam; uniform vec3 uRad, uPlayer; uniform sampler2D uHeightTex, uMaskTex, uNormalTex, uPaddyTex, uFlowTex; uniform float uTime, uMapHalf, uMapCell; uniform vec4 uMouth; varying vec4 vG;
          ${NOISE_GLSL}\n${WIND_GLSL}
          float gH(vec2 p){ vec2 t = (p + uMapHalf) / uMapCell; ivec2 i = ivec2(floor(t)); vec2 f = fract(t); ivec2 m = textureSize(uHeightTex, 0) - 1;
            #define T(a, b) texelFetch(uHeightTex, clamp(i + ivec2(a, b), ivec2(0), m), 0).r
            return mix(mix(T(0, 0), T(1, 0), f.x), mix(T(0, 1), T(1, 1), f.x), f.y); }`)
        .replace('#include <beginnormal_vertex>', /* glsl */ `
          float span = uRad.x * 2.; vec2 gp = mod(aOff.xy * span - uCam + uRad.x, span) - uRad.x + uCam;
          vec2 muv = (gp + uMapHalf + .5 * uMapCell) / (2. * uMapHalf);
          vec2 farm = textureLod(uPaddyTex, muv, 0.).rg; float canal = min(farm.x, farm.y), rice = step(.6, farm.x) * step(canal, .3), field = step(.6, farm.y) * step(canal, .3);
          float plot = jHash(floor(gp / vec2(24., 19.)));
          if (field > .5) gp.y = (floor(gp.y * 1.098) + .5) / 1.098 + (aOff.z - .5) * .12;
          vec4 mk = textureLod(uMaskTex, muv, 0.), zn = textureLod(uFlowTex, muv, 0.); vec3 tn = normalize(textureLod(uNormalTex, muv, 0.).xyz * 2. - 1.);
          float gy = gH(gp), d = length(gp - uCam);
          vec3 objectNormal = normalize(tn + vec3(0., .4, 0.));`)
        .replace('#include <begin_vertex>', /* glsl */ `
          float patchy = jFbm(gp * .055), fl = jNoise(gp * .11 + 30.), cell = 8., hgt = mix(.32, .62, aOff.w), wid = .42;
          if (patchy > .56) { cell = 9.; hgt *= 1.35; }
          if (fl > .70 && aOff.z > .62) { cell = jNoise(gp * .04) > .5 ? 10. : 11.; hgt = .55; wid = .34; }
          float dens = (1. - smoothstep(.12, .4, mk.r)) * smoothstep(.62, .80, tn.y) * (1. - smoothstep(.3, .7, mk.g)) * smoothstep(3.2, 6.5, gy) * (1. - smoothstep(.1, .5, zn.b)) * (1. - .55 * mk.b) * (1. - .75 * zn.a);
          if (mk.g > .28 && mk.g < .75 && gy > 4. && aOff.z > .62 && jNoise(gp * .09 + 70.) > .60) { cell = 15.; hgt = .95; wid = .42; dens = 1.; }
          if (rice > .5) { cell = 12.; hgt = .78; wid = .36; dens = 1.; }
          if (field > .5) { dens = 1.; if (plot > .62) { cell = 14.; hgt = .30; wid = .34; dens = step(.45, aOff.z); } else if (plot > .22) { cell = 13.; hgt = .95; wid = .42; } else { cell = 8.; hgt = .30; } }
          if (farm.x > .3 && canal > .3) dens = 0.;
          if (length(gp - uMouth.xz) < 10.) dens = 0.;
          float k = smoothstep(1.4, 3.4, distance(vec3(gp.x, gy + .4, gp.y), cameraPosition)) * step(aOff.z * .98, dens) * (1. - smoothstep(uRad.x * .78, uRad.x * .98, d)) * smoothstep(uRad.y * .8, uRad.y * 1.3 + .001, d + step(uRad.y, .01) * 10.);
          float sz = mix(1., uRad.z, .8); float ang = aOff.w * 6.283 + position.z * 1.571; vec2 ax = vec2(cos(ang), sin(ang));
          vec3 lp = vec3(ax.x * position.x * wid * sz, position.y * hgt * mix(1., uRad.z, .22), ax.y * position.x * wid * sz) * k;
          if (cell > 13.5 && cell < 14.5) lp = vec3(position.x * wid, .10 + .16 * abs(position.x), (position.y - .5) * 2. * wid) * k * (1. - position.z);
          vec3 wp = vec3(gp.x, gy - .03, gp.y);
          vec2 pd = wp.xz - uPlayer.xz; float push = (1. - smoothstep(.15, .85, length(pd))) * step(abs(wp.y - uPlayer.y), 1.5);
          vec3 transformed = wp + lp + (jadeWind(wp, 1.) * 1.1 + vec3(normalize(pd + .001) * .5, -.5).xzy * push * hgt) * position.y * position.y * k;
          float macro = jFbm(gp * .021);
          vG = vec4(position.y, macro, step(7.5, cell) * step(cell, 9.5), aOff.w);`)
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = vec2(0.);')
        .replace('#include <project_vertex>', 'vMapUv = (vec2(mod(cell, 4.), floor(cell / 4.)) + vec2(position.x * .492 + .5, .996 - position.y * .992)) / 4.;\n#include <project_vertex>');
      s.fragmentShader = leafShading(s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec4 vG;')
        .replace('#include <map_fragment>', `#include <map_fragment>
          diffuseColor.rgb *= mix(vec3(1.), mix(vec3(.74, .88, .62), vec3(1.16, 1.06, .74), vG.y) * (.85 + .3 * vG.w), vG.z);
          float leafOcc = mix(.42, 1., vG.x);`));
    });
    const mesh = new THREE.Mesh(g, mat);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    scene.add(mesh);
    this.rings.push({ mesh, cam });
  }
}
