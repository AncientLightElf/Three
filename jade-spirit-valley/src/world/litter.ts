import * as THREE from 'three';
import { NOISE_GLSL, patch } from '../shaders/globals';
import type { Heightfield } from './heightfield';

/** Pebbles along paths and banks and fallen leaves under trees, wrapped around the camera like the grass. */
export class Litter {
  private meshes: { mesh: THREE.Mesh; radius: number }[] = [];
  private cam = { value: new THREE.Vector2() };

  constructor(scene: THREE.Scene, private hf: Heightfield, count: number) {
    const stone = new THREE.IcosahedronGeometry(1, 0), p = stone.getAttribute('position');
    for (let i = 0; i < p.count; i++) { const k = 0.8 + 0.4 * Math.abs(Math.sin(p.getX(i) * 9.1 + p.getY(i) * 5.3 + p.getZ(i) * 7.7)); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.62, p.getZ(i) * k * 0.8); }
    stone.computeVertexNormals();
    this.ring(scene, stone, count, 11, true);
    this.ring(scene, new THREE.PlaneGeometry(2, 2, 2, 1).rotateX(-Math.PI / 2), Math.round(count * 1.4), 13, false);
  }

  update(c: THREE.Vector3) {
    this.cam.value.set(c.x, c.z);
    for (const { mesh, radius } of this.meshes) mesh.visible = this.hf.within(c, radius);
  }

  private ring(scene: THREE.Scene, base: THREE.BufferGeometry, count: number, radius: number, stone: boolean) {
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, base.getAttribute(k));
    g.setAttribute('aOff', new THREE.InstancedBufferAttribute(new Float32Array(count * 4).map(() => Math.random()), 4));
    g.instanceCount = count;
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.92, side: stone ? THREE.FrontSide : THREE.DoubleSide });
    patch(mat, `litter${stone}`, (s) => {
      Object.assign(s.uniforms, { uCam: this.cam, uNormalTex: { value: this.hf.normalTex }, uPaddyTex: { value: this.hf.paddyTex }, uFlowTex: { value: this.hf.flowTex } });
      s.vertexShader = s.vertexShader
        .replace('#include <common>', /* glsl */ `#include <common>
          attribute vec4 aOff; uniform vec2 uCam; uniform sampler2D uHeightTex, uMaskTex, uNormalTex, uPaddyTex, uFlowTex; uniform float uMapHalf, uMapCell; varying vec3 vTone; varying vec2 vLf;
          ${NOISE_GLSL}
          float gH(vec2 p){ vec2 t = (p + uMapHalf) / uMapCell; ivec2 i = ivec2(floor(t)); vec2 f = fract(t); ivec2 m = textureSize(uHeightTex, 0) - 1;
            #define T(a, b) texelFetch(uHeightTex, clamp(i + ivec2(a, b), ivec2(0), m), 0).r
            return mix(mix(T(0, 0), T(1, 0), f.x), mix(T(0, 1), T(1, 1), f.x), f.y); }`)
        .replace('#include <beginnormal_vertex>', /* glsl */ `
          float R = ${radius.toFixed(1)}, span = R * 2.; vec2 gp = mod(aOff.xy * span - uCam + R, span) - R + uCam, muv = (gp + uMapHalf + .5 * uMapCell) / (2. * uMapHalf);
          vec4 mk = textureLod(uMaskTex, muv, 0.), zn = textureLod(uFlowTex, muv, 0.); vec2 fm = textureLod(uPaddyTex, muv, 0.).rg; vec3 tn = normalize(textureLod(uNormalTex, muv, 0.).xyz * 2. - 1.);
          float edge = smoothstep(.05, .35, mk.r) * (1. - .75 * smoothstep(.55, .9, mk.r)), bank = smoothstep(.12, .5, mk.g), pch = smoothstep(.52, .70, jFbm(gp * .33 + 8.));
          float chance = ${stone ? 'max(max(edge * .85, bank), pch * .28)' : 'smoothstep(.12, .6, mk.b) * .85 * (1. - bank) + .06'};
          chance *= (1. - step(.1, max(fm.x, fm.y))) * (1. - zn.a) * (1. - step(.4, zn.b));
          float k = step(aOff.z, chance) * (1. - smoothstep(R * .75, R, length(gp - uCam))), an = aOff.w * 40., ca = cos(an), sa = sin(an);
          mat3 turn = mat3(ca, 0., sa, 0., 1., 0., -sa, 0., ca); vec3 bx = normalize(cross(tn, vec3(0., 0., 1.))); mat3 lay = mat3(bx, tn, cross(bx, tn));
          vec3 objectNormal = lay * (turn * normal);`)
        .replace('#include <begin_vertex>', stone ? /* glsl */ `
          float sz = mix(.012, .055, pow(aOff.w, 3.)) * k; vec3 transformed = vec3(gp.x, gH(gp) + sz * .15, gp.y) + lay * (turn * position) * sz;
          vTone = mix(vec3(.17, .16, .145), vec3(.36, .33, .29), fract(aOff.w * 17.)) * mix(1., .55, bank); vLf = vec2(0.);` : /* glsl */ `
          float sz = mix(.022, .042, aOff.w) * k; vec3 q = position; q.y += .35 * abs(q.x) + .25 * q.z * q.z * (aOff.w - .3); vec3 transformed = vec3(gp.x, gH(gp) + .012, gp.y) + lay * (turn * (q * vec3(.55, 1., 1.))) * sz;
          float c = fract(aOff.w * 23.); vTone = c < .45 ? vec3(.23, .13, .05) : c < .75 ? vec3(.36, .22, .06) : c < .9 ? vec3(.34, .09, .035) : vec3(.19, .20, .06); vLf = position.xz;`);
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vTone; varying vec2 vLf;')
        .replace('#include <map_fragment>', stone ? 'diffuseColor.rgb = vTone;' : 'if (abs(vLf.x) > (1. - vLf.y * vLf.y) * (1. - .25 * vLf.y)) discard; diffuseColor.rgb = vTone * (abs(vLf.x) < .06 ? 1.35 : 1. - .25 * abs(vLf.x));');
    });
    const m = new THREE.Mesh(g, mat);
    m.frustumCulled = false; m.receiveShadow = true;
    scene.add(m);
    this.meshes.push({ mesh: m, radius });
  }
}
