export type Tier = 'ultra' | 'high' | 'medium' | 'low';

export interface Quality {
  tier: Tier;
  pixelRatio: number;
  msaa: number;
  shadowSize: number;
  shadowRadius: number;
  /** grass tufts per ring (lawn around the camera, meadow, distance) and lawn radius */
  grass: [number, number, number];
  lawn: number;
  /** radius of the meadow ring and tuft scale inside it */
  meadow: [number, number];
  /** width of one tree impostor in texels (height is twice that) */
  impostor: number;
  /** second, finer layer of cliff relief */
  cliffDetail: boolean;
  /** pebbles around the camera */
  litter: number;
  scatterDensity: number;
  /** multiplier on every LOD switch distance */
  lod: number;
  ssr: boolean;
  godrays: boolean;
  bloom: boolean;
  anisotropy: number;
}

const PRESETS: Record<Tier, Omit<Quality, 'tier' | 'pixelRatio'>> = {
  ultra: { msaa: 4, shadowSize: 4096, shadowRadius: 120, grass: [34000, 44000, 30000], lawn: 16, meadow: [62, 1.25], litter: 5200, impostor: 384, cliffDetail: true, scatterDensity: 1, lod: 1.35, ssr: true, godrays: true, bloom: true, anisotropy: 16 },
  high: { msaa: 4, shadowSize: 4096, shadowRadius: 95, grass: [17000, 26000, 16000], lawn: 13, meadow: [54, 1.25], litter: 3200, impostor: 320, cliffDetail: true, scatterDensity: 1, lod: 1, ssr: true, godrays: true, bloom: true, anisotropy: 8 },
  medium: { msaa: 4, shadowSize: 2048, shadowRadius: 70, grass: [10000, 14000, 9000], lawn: 11, meadow: [44, 1.35], litter: 1400, impostor: 256, cliffDetail: false, scatterDensity: 0.75, lod: 0.75, ssr: true, godrays: true, bloom: true, anisotropy: 4 },
  low: { msaa: 0, shadowSize: 1024, shadowRadius: 45, grass: [2200, 7000, 0], lawn: 7, meadow: [25, 1.6], litter: 350, impostor: 160, cliffDetail: false, scatterDensity: 0.5, lod: 0.5, ssr: false, godrays: false, bloom: false, anisotropy: 2 },
};

export const isTouch = matchMedia('(pointer: coarse)').matches;

export function pickQuality(): Quality {
  const asked = new URLSearchParams(location.search).get('q') as Tier | null;
  const tier: Tier = asked && Object.hasOwn(PRESETS, asked) ? asked : isTouch ? 'low' : 'high';
  const cap = tier === 'ultra' ? 2 : tier === 'high' ? 1.5 : tier === 'medium' ? 1.25 : 1;
  return { tier, pixelRatio: Math.min(devicePixelRatio, cap), ...PRESETS[tier] };
}
