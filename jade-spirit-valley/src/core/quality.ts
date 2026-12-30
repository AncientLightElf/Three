export type Tier = 'high' | 'medium' | 'low';

export interface Quality {
  tier: Tier;
  pixelRatio: number;
  msaa: number;
  shadowSize: number;
  shadowRadius: number;
  /** grass tufts per ring, near → far */
  grass: [number, number];
  scatterDensity: number;
  /** multiplier on every LOD switch distance */
  lod: number;
  ssr: boolean;
  godrays: boolean;
  bloom: boolean;
  anisotropy: number;
}

const PRESETS: Record<Tier, Omit<Quality, 'tier' | 'pixelRatio'>> = {
  high: { msaa: 4, shadowSize: 4096, shadowRadius: 95, grass: [36000, 26000], scatterDensity: 1, lod: 1, ssr: true, godrays: true, bloom: true, anisotropy: 8 },
  medium: { msaa: 4, shadowSize: 2048, shadowRadius: 70, grass: [18000, 13000], scatterDensity: 0.75, lod: 0.75, ssr: true, godrays: true, bloom: true, anisotropy: 4 },
  low: { msaa: 0, shadowSize: 1024, shadowRadius: 45, grass: [9000, 7000], scatterDensity: 0.5, lod: 0.5, ssr: false, godrays: false, bloom: false, anisotropy: 2 },
};

export const isTouch = matchMedia('(pointer: coarse)').matches;

export function pickQuality(): Quality {
  const asked = new URLSearchParams(location.search).get('q') as Tier | null;
  const tier: Tier = asked && asked in PRESETS ? asked : isTouch ? 'low' : 'high';
  const cap = tier === 'high' ? 1.5 : tier === 'medium' ? 1.25 : 1;
  return { tier, pixelRatio: Math.min(devicePixelRatio, cap), ...PRESETS[tier] };
}
