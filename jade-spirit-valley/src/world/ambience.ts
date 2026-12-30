import * as THREE from 'three';
import { WATER_LAYER } from '../core/pipeline';
import { FOG_GLSL, G, TERRAIN_LIGHT_GLSL } from '../shaders/globals';
import type { Heightfield } from './heightfield';

/** Life in the air: drifting leaves and pollen by day, fireflies by night, flocks of birds over the valleys. */
export class Ambience {
  constructor(scene: THREE.Scene, hf: Heightfield, rich: boolean) {
    this.motes(scene, rich ? 900 : 260);
    this.birds(scene, hf, rich ? 72 : 30);
  }

  private add(scene: THREE.Scene, g: THREE.BufferGeometry, m: THREE.Material, order: number) { const o = new THREE.Mesh(g, m); o.layers.set(WATER_LAYER); o.renderOrder = order; o.frustumCulled = false; scene.add(o); }

  private motes(scene: THREE.Scene, n: number) {
    const g = new THREE.InstancedBufferGeometry(), s = new Float32Array(n * 4).map(() => Math.random());
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('aS', new THREE.InstancedBufferAttribute(s, 4)); g.instanceCount = n;
    this.add(scene, g, new THREE.ShaderMaterial({
      uniforms: { ...G }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: `attribute vec4 aS; varying vec2 vU; varying vec4 vC; varying vec3 vP; uniform float uTime, uNight, uMapHalf, uMapCell; uniform vec3 uWind; uniform sampler2D uHeightTex, uMaskTex;
        void main(){ float kind = aS.w < .30 ? 0. : aS.w < .72 ? 1. : 2.; vec3 box = kind < .5 ? vec3(44., 15., 44.) : vec3(30., 7., 30.), v = kind < .5 ? vec3(uWind.x * 1.7, -.55, uWind.y * 1.7) : vec3(uWind.x * .3, .04, uWind.y * .3);
          vec3 q = aS.xyz * box + v * uTime + vec3(sin(uTime * (.6 + aS.y) + aS.x * 40.), .4 * sin(uTime * .9 + aS.z * 30.), cos(uTime * (.5 + aS.z) + aS.y * 40.)) * (kind < .5 ? .9 : .7);
          vec3 p = mod(q - cameraPosition, box) - box * .5 + cameraPosition; vec2 u = (p.xz + uMapHalf + .5 * uMapCell) / (2. * uMapHalf); vec4 mk = texture2D(uMaskTex, u); float gy = texelFetch(uHeightTex, ivec2(u * vec2(textureSize(uHeightTex, 0))), 0).r;
          float d = length(p - cameraPosition), wood = smoothstep(.05, .5, mk.b), size, a;
          if (kind < .5) { size = .055 + .035 * aS.x; a = (.25 + .75 * wood) * (1. - uNight * .6); vC = vec4(mix(vec3(.30, .34, .08), vec3(.62, .25, .07), step(.6, aS.z)), 0.); }
          else if (kind < 1.5) { size = .016; a = .55 * (1. - uNight); vC = vec4(vec3(1.0, .92, .66), .5); }
          else { float bl = pow(.5 + .5 * sin(uTime * (1.1 + aS.x) + aS.y * 50.), 4.); size = .10; a = uNight * bl * (.35 + .65 * wood) * smoothstep(6., 1., p.y - gy); vC = vec4(vec3(1.6, 2.6, .5) * 1.6, 1.); }
          a *= smoothstep(.0, .5, p.y - gy) * smoothstep(box.x * .5, box.x * .34, d) * smoothstep(.4, 1.5, d); vC.a += floor(a * 200.) * 2.;
          vec4 w = viewMatrix * vec4(p, 1.); float r = uTime * (1.5 + 2. * aS.y) + aS.x * 20.; vec2 c = position.xy; if (kind < .5) { c.x *= .55 * cos(r * 1.3); c = mat2(cos(r), sin(r), -sin(r), cos(r)) * c; }
          w.xy += c * size * step(.004, a); vP = p; vU = position.xy; gl_Position = projectionMatrix * w; }`,
      fragmentShader: `varying vec2 vU; varying vec4 vC; varying vec3 vP; uniform vec3 uSunColor;\n${FOG_GLSL}\n${TERRAIN_LIGHT_GLSL}
        void main(){ float r = length(vU); if (r > 1.) discard; float a = floor(vC.a * .5) / 200., k = vC.a - floor(vC.a * .5) * 2.; float soft = k < .25 ? step(abs(vU.x), 1. - vU.y * vU.y) : pow(1. - r, 2.);
          vec3 l = k > .8 ? vec3(1.) : uSunColor * .32 * jadeSun(vP) + uFogCool * .55; gl_FragColor = vec4(vC.rgb * l, a * soft); }`,
    }), 5);
  }

  private birds(scene: THREE.Scene, hf: Heightfield, n: number) {
    const L = hf.layout, homes = [[L.lakes[0][0], 175, L.lakes[0][1]], [0, 235, -230], [L.town[0], 48, L.town[1] + 90], [180, 60, 480], [-420, 190, 120], [L.pavilion[0], 165, L.pavilion[2]]];
    const g = new THREE.InstancedBufferGeometry(), a = new Float32Array(n * 4), b = new Float32Array(n * 4);
    // body plus two wings; x = span, z = length
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.9, 0.12, 0, 0, 0, 0, 0.9, -0.12, 0, 0, 0.1, 0, -0.35, 1.7, 0, 0.1, 0.1, 0, 0.35, -0.1, 0, -0.35, -1.7, 0, 0.1, -0.1, 0, 0.35], 3));
    g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 7, 9, 8]);
    for (let i = 0; i < n; i++) { const f = i % homes.length, h = homes[f]; a.set([h[0], h[1], h[2], 45 + f * 11], i * 4); b.set([Math.random() * 0.5, Math.random() * 16 - 8, Math.random() * 14 - 7, Math.random()], i * 4); }
    g.setAttribute('aH', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('aB', new THREE.InstancedBufferAttribute(b, 4)); g.instanceCount = n;
    this.add(scene, g, new THREE.ShaderMaterial({
      uniforms: { ...G }, side: THREE.DoubleSide,
      vertexShader: `attribute vec4 aH, aB; uniform float uTime, uNight; varying vec3 vP;
        void main(){ float t = uTime * 8.5 / aH.w + aB.x + aH.x; vec2 c = vec2(cos(t), sin(t)), d = vec2(-c.y, c.x); vec3 o = aH.xyz + vec3(c.x * (aH.w + aB.y), aB.z + 7. * sin(uTime * .13 + aH.w), c.y * (aH.w + aB.y));
          float flap = sin(uTime * (7. + 2. * aB.w) + aB.w * 30.) * smoothstep(-.3, .5, sin(uTime * .5 + aB.w * 9.)); vec3 q = position * .42; q.y += abs(q.x) * (flap * .7 + .12);
          vP = o + (vec3(-c.x, .25, -c.y) * q.x + vec3(0., 1., 0.) * q.y - vec3(d.x, 0., d.y) * q.z) * step(uNight, .6); gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }`,
      fragmentShader: `varying vec3 vP; uniform vec3 uSunColor;\n${FOG_GLSL}\n void main(){ gl_FragColor = vec4(jadeFog(vec3(.16, .17, .18) * (uSunColor * .2 + uFogCool), cameraPosition, vP), 1.); }`,
    }), 2);
  }
}
