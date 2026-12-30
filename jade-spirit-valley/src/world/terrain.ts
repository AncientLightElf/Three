import * as THREE from 'three';
import type { Heightfield } from './heightfield';
import { GROUND_GLSL, type SurfaceSet } from './surfaces';
import { NOISE_GLSL, patch } from '../shaders/globals';

const CHUNK = 64; // cells
const LODS = [1, 2, 4, 8];

/** Chunked heightfield. Every chunk shares per-LOD index buffers and has skirts to hide cracks. */
export class Terrain {
  readonly group = new THREE.Group();
  private chunks: { cx: number; cz: number; box: THREE.Box3; geo: (THREE.BufferGeometry | undefined)[]; mesh: THREE.Mesh; lod: number }[] = [];
  private index: THREE.BufferAttribute[] = [];

  constructor(private hf: Heightfield, surfaces: SurfaceSet, private lodScale: number, private cliff: THREE.Texture, private detail: boolean) {
    this.group.name = 'terrain';
    const mat = this.material(surfaces);
    for (const step of LODS) this.index.push(this.makeIndex(CHUNK / step));
    const k = hf.n / CHUNK;
    for (let j = 0; j < k; j++)
      for (let i = 0; i < k; i++) {
        const geo: (THREE.BufferGeometry | undefined)[] = [];
        const mesh = new THREE.Mesh(undefined, mat);
        mesh.receiveShadow = true;
        mesh.matrixAutoUpdate = false;
        const cx = (i + 0.5) * CHUNK * hf.cell - hf.half, cz = (j + 0.5) * CHUNK * hf.cell - hf.half;
        const c = { cx, cz, box: new THREE.Box3(), geo, mesh, lod: -1 };
        this.chunks.push(c);
        this.group.add(mesh);
        this.setLod(c, i, j, 3);
      }
  }

  update(p: THREE.Vector3) {
    const k = this.hf.n / CHUNK, w = CHUNK * this.hf.cell;
    this.chunks.forEach((c, id) => {
      const d = Math.max(0, Math.max(Math.abs(p.x - c.cx), Math.abs(p.z - c.cz)) - w / 2) / this.lodScale;
      this.setLod(c, id % k, (id / k) | 0, d < 110 ? 0 : d < 330 ? 1 : d < 650 ? 2 : 3);
    });
  }

  private setLod(c: (typeof this.chunks)[number], i: number, j: number, lod: number) {
    if (c.lod === lod) return;
    c.lod = lod;
    c.mesh.geometry = c.geo[lod] ??= this.makeGeometry(i * CHUNK, j * CHUNK, lod);
  }

  private makeGeometry(oi: number, oj: number, lod: number) {
    const { hf } = this, s = LODS[lod], m = CHUNK / s, n = hf.n, row = m + 3;
    const pos = new Float32Array(row * row * 3);
    let k = 0, lo = Infinity, hi = -Infinity;
    for (let b = -1; b <= m + 1; b++)
      for (let a = -1; a <= m + 1; a++) {
        const skirt = a < 0 || b < 0 || a > m || b > m;
        const gi = Math.min(n - 1, oi + Math.min(m, Math.max(0, a)) * s), gj = Math.min(n - 1, oj + Math.min(m, Math.max(0, b)) * s);
        const y = hf.h[gj * n + gi];
        if (y < lo) lo = y; if (y > hi) hi = y;
        pos[k++] = gi * hf.cell - hf.half; pos[k++] = skirt ? y - 3 * s - 1 : y; pos[k++] = gj * hf.cell - hf.half;
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setIndex(this.index[lod]);
    const x0 = oi * hf.cell - hf.half, z0 = oj * hf.cell - hf.half, w = CHUNK * hf.cell;
    g.boundingBox = new THREE.Box3(new THREE.Vector3(x0, lo - 10, z0), new THREE.Vector3(x0 + w, hi, z0 + w));
    g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
    return g;
  }

  private makeIndex(m: number) {
    const row = m + 3, idx: number[] = [];
    for (let b = 0; b < row - 1; b++)
      for (let a = 0; a < row - 1; a++) {
        const i = b * row + a;
        if ((a + b) & 1) idx.push(i, i + row, i + 1, i + 1, i + row, i + row + 1);
        else idx.push(i, i + row, i + row + 1, i, i + row + 1, i + 1);
      }
    return new THREE.BufferAttribute(new Uint16Array(idx), 1);
  }

  private material(s: SurfaceSet) {
    const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
    const cave = this.hf.layout.cave;
    mat.defines = { ...mat.defines, NEAR_DETAIL: this.detail ? '16.' : '5.', ...(this.detail && { CLIFF_DETAIL: '' }) };
    return patch(mat, 'terrain', (sh) => {
      Object.assign(sh.uniforms, s.uniforms, {
        uNormalTex: { value: this.hf.normalTex }, uPaddyTex: { value: this.hf.paddyTex }, uFlowTex: { value: this.hf.flowTex },
        uCove: { value: new THREE.Vector2(this.hf.layout.cove[0], this.hf.layout.cove[2]) },
        uSea: { value: this.hf.layout.sea }, uCliff: { value: this.cliff },
        uMouth: { value: new THREE.Vector4(...cave) },
      });
      sh.vertexShader = sh.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0., 1., 0.);');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform sampler2D uNormalTex, uPaddyTex, uFlowTex; uniform sampler2D uCliff; uniform vec4 uMouth; uniform vec2 uCove; uniform float uSea;
          ${NOISE_GLSL}\n${GROUND_GLSL}\n${s.glsl}`)
        .replace('#include <map_fragment>', /* glsl */ `
          // opening for the cliff cave
          vec3 mq = vJadeW - uMouth.xyz; vec2 md = vec2(cos(uMouth.w), sin(uMouth.w)); mq = vec3(dot(mq.xz, md), mq.y, mq.z * md.x - mq.x * md.y);
          if (mq.x > .5 && mq.x < 40. && mq.y > (mq.x > 2.5 ? -.7 : .15) && mq.y < 6.2 && abs(mq.z) < 3.3 * sqrt(max(0., 1. - pow(max(mq.y - 1.6, 0.) / 4.6, 2.)))) discard;
          vec2 muv = jadeMapUv(vJadeW.xz);
          vec3 tN = normalize(texture2D(uNormalTex, muv).xyz * 2. - 1.);
          vec4 tM = texture2D(uMaskTex, muv);
          vec2 farm = texture2D(uPaddyTex, muv).rg;
          float canal = smoothstep(.3, .7, min(farm.x, farm.y));
          float paddy = max(smoothstep(.35, .75, farm.x), canal), tilled = smoothstep(.35, .7, farm.y) * (1. - canal);
          float dist = length(vJadeW - cameraPosition);
          float macro = jFbm(vJadeW.xz * .021), micro = jFbm(vJadeW.xz * .34);
          float steep = 1. - tN.y;
          float wood = smoothstep(.15, .6, tM.b); float wRock = smoothstep(.20, .34, steep + (macro - .5) * .16 + (micro - .5) * .08 - wood * .13);
          float fine = dist < 110. ? jNoise(vJadeW.xz * 2.7) * .6 + jNoise(vJadeW.xz * 7.3) * .4 : .5;
          float wPath = smoothstep(.36, .60, tM.r + (micro - .5) * .55 + (fine - .5) * .34) * (1. - wRock), verge = smoothstep(.04, .34, tM.r) * (1. - wPath);
          float wWet = smoothstep(.30, .75, tM.g + (micro - .5) * .35) * (1. - wRock);
          float wFor = forestShare(tM.b, macro) * (1. - wRock) * (1. - wPath) * (1. - wWet);
          surfInit(vJadeW);
          Surf S = surfTop(L_GRASS, vJadeW, tN, dist);
          S.col = grassGround(S.col, macro);
          if (wFor > .01) { Surf F = surfTop(L_FOREST, vJadeW, tN, dist); F.col = forestGround(F.col, S.col, .38 + .30 * smoothstep(.4, .65, micro) + .2 * smoothstep(40., 160., dist));
          S = surfMix(S, F, wFor); }
          // worn patches: bare earth ringed by small stones, more of them beside paths
          float bare = wRock > .99 || dist > 250. ? 0. : smoothstep(.61, .75, jFbm(vJadeW.xz * .24 + 40.) + (fine - .5) * .16 + verge * .16 - wFor * .05) * (1. - wRock) * (1. - smoothstep(140., 260., dist));
          if (bare > .01) { Surf E = surfTop(L_SOIL, vJadeW, tN, dist); E.col = mix(vec3(dot(E.col, vec3(.3, .5, .2))), E.col, .55) * vec3(1.12, 1.10, .92) + vec3(.022, .021, .012); if (dist < 60.) { Surf P = surfTop(L_GRAVEL, vJadeW, tN, dist, 1.7); P.col *= vec3(.80, .77, .70); E = surfMix(E, P, smoothstep(.50, .76, fine + verge * .18) * .8); } S = surfMix(S, E, bare * mix(.82, .5, smoothstep(30., 110., dist))); }
          if (wWet > .01) S = surfMix(S, surfTop(L_GRAVEL, vJadeW, tN, dist), wWet);
          vec4 zone = texture2D(uFlowTex, muv);
          // close-up relief: the same layer again at blade and crumb size
          if (dist < NEAR_DETAIL && wRock < .99) { float k = 1. - smoothstep(NEAR_DETAIL * .3, NEAR_DETAIL, dist); Surf D = surfTop(wFor > .5 ? L_FOREST : bare > .5 ? L_SOIL : L_GRASS, vJadeW, tN, dist, 3.1); S.n = normalize(S.n + (D.n - tN) * .85 * k); S.col *= mix(1., clamp(.42 + D.h * 1.15, .5, 1.5), .75 * k); S.ao *= mix(1., D.ao, .6 * k); }
          // soil drinks water near rivers and lakes
          float soak = smoothstep(.03, .45, tM.g + (micro - .5) * .12) * (1. - wRock); S.col *= mix(1., .58, soak); S.rough *= mix(1., .62, soak);
          if (wPath * (1. - zone.a) > .01) S = surfMix(S, surfTop(L_PATH, vJadeW, tN, dist), wPath * (1. - zone.a));
          if (wPath * zone.a > .01) S = surfMix(S, surfTop(L_COBBLE, vJadeW, tN, dist), wPath * zone.a);
          // shape of the wall itself: hollows and ribs from the slope field, rubble where the ground above is cliff
          vec2 px = vec2(5. / (2. * uMapHalf), 0.);
          float up = steep > .03 && wRock < .99 ? 2. - 2. * textureLod(uNormalTex, muv - normalize(tN.xz + 1e-4) * px.x * 2.2, 0.).y : 0.;
          float talus = smoothstep(.30, .46, up + (micro - .5) * .16) * (1. - wRock) * (1. - wPath) * (1. - tM.g) * (1. - zone.b);
          if (talus > .01) { Surf G2 = surfTop(L_GRAVEL, vJadeW, tN, dist, .42); G2.col *= vec3(.98, .95, .88) * (.62 + .5 * macro); S = surfMix(S, G2, talus * smoothstep(.25, .62, micro * .7 + talus * .35) * .9); }
          if (wRock > .01) {
            float curve = clamp((textureLod(uNormalTex, muv + px.xy, 0.).x - textureLod(uNormalTex, muv - px.xy, 0.).x + textureLod(uNormalTex, muv + px.yx, 0.).z - textureLod(uNormalTex, muv - px.yx, 0.).z) * 1.6, -1., 1.);
            // 64 m relief sheet on the two upright planes: joints, bedding, runnels
            vec2 wa = pow(abs(tN.xz), vec2(4.)); wa /= wa.x + wa.y + 1e-5; vec3 cp = vec3(vJadeW.x + (macro - .5) * 26., vJadeW.y + (jNoise(vJadeW.xz * .011) - .5) * 40., vJadeW.z + (macro - .5) * 26.) / 64., cx = surfDx / 64., cy = surfDy / 64.;
            vec3 ca = textureGrad(uCliff, cp.zy, cx.zy, cy.zy).xyz, cb = textureGrad(uCliff, cp.xy + .37, cx.xy, cy.xy).xyz; vec2 ta = ca.xy * 2. - 1., tb = cb.xy * 2. - 1.;
            float relief = ca.z * wa.x + cb.z * wa.y; vec3 big = vec3(tb.x * wa.y, ta.y * wa.x + tb.y * wa.y, ta.x * wa.x);
            #ifdef CLIFF_DETAIL
            if (dist < 700.) { ca = textureGrad(uCliff, cp.zy * 3.3 + .21, cx.zy * 3.3, cy.zy * 3.3).xyz; cb = textureGrad(uCliff, cp.xy * 3.3 + .53, cx.xy * 3.3, cy.xy * 3.3).xyz; ta = ca.xy * 2. - 1.; tb = cb.xy * 2. - 1.;
              relief += (ca.z * wa.x + cb.z * wa.y - .5) * .6; big += vec3(tb.x * wa.y, ta.y * wa.x + tb.y * wa.y, ta.x * wa.x) * .55; }
            #endif
            float upright = smoothstep(.26, .55, steep); vec3 cN = normalize(tN + big * 1.25 * upright);
            Surf R = surfTri(L_ROCK, vJadeW, tN, dist, 1.);
            if (dist < 26.) { Surf D = surfTri(L_ROCK, vJadeW, tN, dist, 4.3); float dk = 1. - smoothstep(9., 26., dist); R.col *= mix(1., clamp(dot(D.col, vec3(.333)) * 4.2, .45, 1.6), dk * .8); R.n = normalize(R.n + (D.n - tN) * .75 * dk); }
            R.n = normalize(R.n + (cN - tN) * 1.1); float mossy = smoothstep(.62, .88, cN.y + (macro - .5) * .5) * .75;
            R.col = mix(R.col, R.col * vec3(.50, .66, .30) * 1.25, mossy);
            // granite wall: warm freshly broken faces, dark water streaks, mineral bands, plants on ledges
            vec2 aw = abs(tN.xz); float facing = smoothstep(.35, .65, aw.x / (aw.x + aw.y + 1e-4)); vec3 across = vec3(vJadeW.x, vJadeW.z, vJadeW.y); float wall = smoothstep(.36, .62, steep);
            float streak = mix(jFbm(across.xz * vec2(.16, .012)) * .65 + jNoise(across.xz * vec2(.55, .03)) * .35, jFbm(across.yz * vec2(.16, .012) + 40.) * .65 + jNoise(across.yz * vec2(.55, .03) + 9.) * .35, facing), patchy = jFbm(vJadeW.xz * .013 + vJadeW.y * .019);
            float lum = dot(R.col, vec3(.30, .55, .15)); vec3 stone = lum * mix(vec3(.98, 1.0, .99), vec3(1.42, 1.13, .82), smoothstep(.36, .66, patchy)) * 1.12;
            R.col = mix(R.col, stone, .75 * wall + .25); R.col *= mix(1., mix(.58, 1.14, smoothstep(.30, .62, streak)), wall * .7);
            R.col *= .86 + .28 * jNoise(vec2(across.z * .09 + macro * 3., macro * 5.));
            float ledge = smoothstep(.54, .68, jFbm(vJadeW.xz * .09 + vJadeW.y * vec2(.05, .11))) * smoothstep(.40, .62, cN.y) * (1. - smoothstep(.55, .72, steep)) * (.35 + .65 * wood);
            // hollows hold shadow and damp, ribs are bleached
            float form = (relief - .5) * 1.5 * upright - curve * .55; R.col *= clamp(1. + form, .34, 1.62); R.ao *= clamp(1. + form * .7, .42, 1.);
            ledge = max(ledge, (1. - smoothstep(48., 66., distance(vJadeW.xz, uCove))) * smoothstep(.34, .56, micro * .5 + macro * .4 + tN.y * .22));
            R.col = mix(R.col, vec3(.052, .082, .026) * (.7 + .8 * micro), ledge * .85); R.rough = mix(R.rough, .95, ledge);
            S = surfMix(S, R, wRock);
          }
          // volcano: ash and scoria replace vegetation with altitude, embers near the vent
          float ash = zone.b;
          S.col = mix(S.col, S.col * vec3(.34, .31, .30) + vec3(.012, .008, .006), ash);
          // beach and sea floor
          float shore = smoothstep(4.6, 2.2, vJadeW.y - uSea + (macro - .5) * 2.4) * step(tM.g, .6) * (1. - smoothstep(.12, .3, steep)) * (1. - wPath * zone.a);
          if (shore > .01) S = surfMix(S, surfTop(L_SAND, vJadeW, tN, dist), shore);
          float damp = shore * smoothstep(.85, .1, vJadeW.y - uSea + .25 * sin(uTime * .55 + vJadeW.x * .05));
          S.col *= mix(1., .58, damp); S.rough = mix(S.rough, .22, damp);
          // ploughed beds
          float afar = smoothstep(55., 150., dist);
          if (tilled > .01) {
          Surf T = surfTop(L_SOIL, vJadeW, tN, dist);
          float furrow = sin(vJadeW.z * 6.9); T.n = normalize(T.n + vec3(0., 0., cos(vJadeW.z * 6.9) * .5 * (1. - smoothstep(30., 90., dist)))); T.ao *= .72 + .28 * furrow; 
          float plot = jHash(floor(vJadeW.xz / vec2(24., 19.)));
          T.col = mix(T.col, plot > .62 ? vec3(.10, .17, .05) : plot > .22 ? vec3(.36, .27, .09) : vec3(.13, .19, .05), afar * .72);
          S = surfMix(S, T, tilled); }
          // flooded paddies and irrigation canals: mud under a thin sheet of water
          float flood = paddy * (1. - wPath);
          float fl = mix(.35, 2.4, canal);
          vec2 rp = vJadeW.xz * mix(2.6, 1.5, canal);
          vec3 rip = vec3(jNoise(rp + uTime * vec2(.3, fl)) - .5, 0., jNoise(rp.yx * 1.3 - uTime * vec2(fl, .2)) - .5);
          S.col = mix(S.col, mix(vec3(.050, .054, .034), vec3(.030, .062, .055), canal), flood * .94);
          S.rough = mix(S.rough, .05, flood);
          S.n = normalize(mix(S.n, vec3(0., 1., 0.) + rip * mix(.02, .12, canal), flood));
          S.ao = mix(S.ao, 1., flood);
          float crop = flood * (1. - canal) * afar * .7; S.col = mix(S.col, vec3(.10, .185, .045), crop); S.rough = mix(S.rough, .8, crop);
          S.rough *= mix(1., .75, wWet); S.col *= mix(1., .86, wWet);
          diffuseColor.rgb = S.col;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = S.rough;')
        .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize((viewMatrix * vec4(S.n, 0.)).xyz); vec3 nonPerturbedNormal = normal;')
        .replace('#include <normal_fragment_maps>', '')
        .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= S.ao; reflectedLight.directDiffuse *= mix(1., S.ao, .45);');
    });
  }
}
