import * as THREE from 'three';
import { leafShading, WIND_GLSL } from '../core/assets';
import type { Quality } from '../core/quality';
import { G, NOISE_GLSL, patch } from '../shaders/globals';
import type { Heightfield } from './heightfield';
import { GROUND_GLSL, LAYERS, type SurfaceSet } from './surfaces';

/** Camera-following tufts placed in the vertex shader: grass, flowers, reeds, rice, wheat and cabbage follow the baked masks. */
export class Grass {
  private rings: { mesh: THREE.Mesh; cam: { value: THREE.Vector2 }; radius: number }[] = [];

  constructor(scene: THREE.Scene, private hf: Heightfield, private surf: SurfaceSet, atlas: THREE.Texture, q: Quality) {
    const reach = 60 * Math.sqrt(q.lod);
    this.ring(scene, atlas, q.grass[0], q.lawn, 0, 1, q.msaa > 0);
    this.ring(scene, atlas, q.grass[1], q.meadow[0], q.lawn * 0.55, q.meadow[1], q.msaa > 0);
    if (q.grass[2]) this.ring(scene, atlas, q.grass[2], reach * 2.4, reach * 0.5, 2.2, q.msaa > 0);
  }

  update(cam: THREE.Vector3) { for (const r of this.rings) { r.cam.value.set(cam.x, cam.z); r.mesh.visible = this.hf.within(cam, r.radius); } }

  private ring(scene: THREE.Scene, map: THREE.Texture, count: number, radius: number, inner: number, size: number, msaa: boolean) {
    const g = new THREE.InstancedBufferGeometry(), pos: number[] = [], idx: number[] = [];
    // x: -1..1 across, y: 0..1 up, z: card index
    const seg = size > 2 ? 1 : 2;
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
        uCam: cam, uRad: { value: new THREE.Vector3(radius, inner, size) }, uNormalTex: { value: this.hf.normalTex }, uPaddyTex: { value: this.hf.paddyTex }, uFlowTex: { value: this.hf.flowTex }, uWind: G.uWind, uSurfCol: this.surf.uniforms.uSurfCol, uMouth: { value: new THREE.Vector4(...this.hf.layout.cave) },
      });
      s.vertexShader = s.vertexShader
        .replace('#include <common>', /* glsl */ `#include <common>
          attribute vec4 aOff; uniform vec2 uCam; uniform vec3 uRad, uPlayer; uniform sampler2D uHeightTex, uMaskTex, uNormalTex, uPaddyTex, uFlowTex; uniform float uTime, uMapHalf, uMapCell; uniform vec4 uMouth; varying vec4 vG; varying vec3 vRoot; varying float vShade;
          precision highp sampler2DArray; uniform sampler2DArray uSurfCol;
          ${GROUND_GLSL}\n${NOISE_GLSL}\n${WIND_GLSL}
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
          float patchy = jFbm(gp * .055), fl = jNoise(gp * .11 + 30.), kindG = fract(aOff.w * 7.31 + aOff.z * 3.7), cell = 8., hgt = mix(.15, .25, aOff.w), wid = .30;
          // short sward, taller tufts and seeding grass mixed by patches
          float tall = smoothstep(.36, .66, patchy);
          if (kindG < .16 + .44 * tall) { cell = 9.; hgt = mix(.26, .40, aOff.w); wid = .30; }
          if (kindG > .97 - .15 * tall) { cell = 15.; hgt = mix(.42, .58, aOff.w); wid = .27; }
          if (fl > .70 && kindG > .60 && kindG < .72) { cell = jNoise(gp * .04) > .5 ? 10. : 11.; hgt = .42; wid = .28; }
          float dens = (1. - smoothstep(.22, .56, mk.r + (jNoise(gp * 1.7) - .5) * .34)) * smoothstep(.60, .74, tn.y) * (1. - smoothstep(.3, .7, mk.g)) * smoothstep(3.2, 6.5, gy) * (1. - smoothstep(.1, .5, zn.b)) * (1. - .38 * mk.b) * (1. - .72 * smoothstep(.58, .70, jFbm(gp * .24 + 40.))) * (1. - .75 * zn.a);
          if (mk.g > .28 && mk.g < .75 && gy > 4. && aOff.z > .62 && jNoise(gp * .09 + 70.) > .60) { cell = 15.; hgt = .95; wid = .42; dens = 1.; }
          if (rice > .5) { cell = 12.; hgt = .78; wid = .36; dens = 1.; }
          if (field > .5) { dens = 1.; if (plot > .62) { cell = 14.; hgt = .30; wid = .34; dens = step(.45, aOff.z); } else if (plot > .22) { cell = 13.; hgt = .95; wid = .42; } else { cell = 8.; hgt = .30; } }
          if (uRad.y < .01 && rice + field > .5) dens *= step(aOff.z, .24);
          if (farm.x > .3 && canal > .3) dens = 0.;
          if (length(gp - uMouth.xz) < 10.) dens = 0.;
          float k = smoothstep(.35, mix(.8, 2.6, step(.3, hgt)), distance(vec3(gp.x, gy + .4, gp.y), cameraPosition)) * step(aOff.z * .98, dens) * (1. - smoothstep(uRad.x * .78, uRad.x * .98, d)) * smoothstep(uRad.y * .8, uRad.y * 1.3 + .001, d + step(uRad.y, .01) * 10.);
          float sz = mix(1., uRad.z, .8); float ang = aOff.w * 6.283 + position.z * 1.571; vec2 ax = vec2(cos(ang), sin(ang));
          vec3 lp = vec3(ax.x * position.x * wid * sz, position.y * hgt * mix(1., uRad.z, .22), ax.y * position.x * wid * sz) * k;
          if (cell > 13.5 && cell < 14.5) lp = vec3(position.x * wid, .10 + .16 * abs(position.x), (position.y - .5) * 2. * wid) * k * (1. - position.z);
          vec3 wp = vec3(gp.x, gy - .03, gp.y);
          vec2 pd = wp.xz - uPlayer.xz; float push = (1. - smoothstep(.15, .85, length(pd))) * step(abs(wp.y - uPlayer.y), 1.5);
          vec3 transformed = wp + lp + (jadeWind(wp, 1.) * (hgt * 2.2) + vec3(normalize(pd + .001) * .5, -.5).xzy * push * hgt) * position.y * position.y * k;
          float macro = jFbm(gp * .021);
          vec3 rg = textureLod(uSurfCol, vec3(gp * ROOT_G, 0.), 4.5).rgb, rf = textureLod(uSurfCol, vec3(gp * ROOT_F, 1.), 4.5).rgb; vRoot = grassGround(rg, macro); vRoot = mix(vRoot, forestGround(rf, vRoot, .5), forestShare(mk.b, macro)); vRoot *= mix(1., .62, smoothstep(.30, .75, mk.g)); vShade = mix(.66, 1.06, smoothstep(.15, .75, jNoise(gp * .55) * .6 + jNoise(gp * 2.1 + 5.) * .4)) * mix(.90, 1.06, aOff.w);
          vG = vec4(position.y, macro, step(7.5, cell) * (step(cell, 9.5) + step(14.5, cell)), aOff.w);`.replace('ROOT_G', (1 / LAYERS.grass).toFixed(4)).replace('ROOT_F', (1 / LAYERS.forest).toFixed(4)))
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = vec2(0.);')
        .replace('#include <project_vertex>', 'vMapUv = (vec2(mod(cell, 4.), floor(cell / 4.)) + vec2(position.x * .492 + .5, .996 - position.y * .992)) / 4.;\n#include <project_vertex>');
      s.fragmentShader = leafShading(s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec4 vG; varying vec3 vRoot; varying float vShade;')
        .replace('#include <map_fragment>', `#include <map_fragment>
          diffuseColor.rgb *= mix(vec3(1.), mix(vec3(.74, .88, .62), vec3(1.16, 1.06, .74), vG.y) * (.85 + .3 * vG.w), vG.z);
          { float far = min(length(vJadeW - cameraPosition), 40.) / 40.; diffuseColor.a *= mix(1. + .9 * far, 1. + .25 * far, smoothstep(.25, .95, vG.x + (fract(sin(dot(floor(vMapUv * 300.), vec2(12.99, 78.23))) * 43758.5) - .5) * .35)); } // thin blades survive minification
          diffuseColor.rgb = mix(vRoot * mix(.70, 1.12, vG.x), diffuseColor.rgb * vec3(.80, .92, .84), vG.z > .5 ? smoothstep(.0, .75, vG.x) * .80 : smoothstep(.0, .3, vG.x));
          diffuseColor.rgb *= mix(1., vShade, vG.z);
          float leafOcc = mix(.55, 1., vG.x);`));
    });
    const mesh = new THREE.Mesh(g, mat);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    scene.add(mesh);
    this.rings.push({ mesh, cam, radius });
  }
}
