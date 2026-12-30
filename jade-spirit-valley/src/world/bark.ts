import * as THREE from 'three';
import { leafShading, WIND_GLSL } from '../core/assets';
import { G, NOISE_GLSL, patch } from '../shaders/globals';
import type { SurfaceSet } from './surfaces';

/** baked set plus tiling grain, which the 6 cm texels cannot hold up close */
export const sandstone = (m: THREE.MeshStandardMaterial, s: SurfaceSet) => patch(m, 'karst', (sh) => {
  Object.assign(sh.uniforms, s.uniforms);
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', `#include <common>\n${NOISE_GLSL}\n${s.glsl}`)
    .replace('#include <map_fragment>', /* glsl */ `#include <map_fragment>
      float dist = length(vJadeW - cameraPosition), grain = 1. - smoothstep(30., 90., dist); vec3 gN = vec3(0.);
      if (grain > 0.) { surfInit(vJadeW); vec3 fN = normalize(cross(dFdx(vJadeW), dFdy(vJadeW))); Surf D = surfTri(L_ROCK, vJadeW, fN, dist, 1.4); diffuseColor.rgb *= mix(1., clamp(dot(D.col, vec3(.333)) * 4.4, .55, 1.5), grain * .75); gN = (D.n - fN) * grain; }`)
    .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + (viewMatrix * vec4(gN, 0.)).xyz * .7);');
});

/** wind, soft crown normals and light through petals or leaves for meshes that carry `_WIND`; `glow` tints the transmitted light */
export const petals = (m: THREE.MeshStandardMaterial, glow = 'vec3(1., .82, .88)', bend = 0.55): THREE.MeshStandardMaterial => {
  m.alphaToCoverage = !!m.map; m.normalMap = null; // leaf shading works on soft canopy normals
  return patch(m, `blossom${glow}${bend}`, (sh) => {
    sh.uniforms.uWind = G.uWind;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec4 _wind; uniform float uTime; varying float vOcc;\n${WIND_GLSL}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vOcc = _wind.w; mat4 toW = modelMatrix;
        #ifdef USE_INSTANCING
          toW = toW * instanceMatrix;
        #endif
        vec3 root = (toW * vec4(position, 1.)).xyz;
        transformed += transpose(mat3(toW)) * (jadeWind(root + _wind.y * 3., _wind.x * ${bend.toFixed(2)}) + vec3(sin(uTime * 5.3 + _wind.y * 40.), cos(uTime * 4.7 + _wind.y * 31.), sin(uTime * 6.1 + _wind.y * 17.)) * .012 * _wind.z);`);
    sh.fragmentShader = leafShading(sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vOcc;')
      .replace('#include <map_fragment>', '#include <map_fragment>\nfloat leafOcc = vOcc;'))
      .replace('vec3(1.0, 1.0, .5) * directional', `${glow} * directional`);
  }) as THREE.MeshStandardMaterial;
};
