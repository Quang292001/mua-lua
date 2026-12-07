import { Color } from 'three';

/** World Palette from the Figma Style Guide: one set of colors per time of day. */
export interface WorldColors {
  sky: Color;
  light: Color;
  leaf: Color;
  water: Color;
  accent: Color;
}

const make = (sky: string, light: string, leaf: string, water: string, accent: string): WorldColors => ({
  sky: new Color(sky),
  light: new Color(light),
  leaf: new Color(leaf),
  water: new Color(water),
  accent: new Color(accent),
});

export const PALETTE = {
  sang: make('#F4C9A8', '#FFD9A0', '#7FB069', '#A8D5D8', '#F28F6B'),
  trua: make('#8EC9EC', '#FFF4D6', '#5FAE4B', '#4FB3C9', '#F2C14E'),
  chieu: make('#F2A65A', '#FFB562', '#8DA43E', '#E8A27A', '#D9553A'),
  dem: make('#1F2A4D', '#7F9CD6', '#2F5D4E', '#2E4A7A', '#FFC46B'),
};

/** Rice growth stages: mạ, mới cấy, đẻ nhánh, trổ bông, chín. */
export const RICE_STAGES = [
  { name: 'Mạ', color: '#A8E06A', height: 0.28 },
  { name: 'Mới cấy', color: '#8CCB52', height: 0.4 },
  { name: 'Đẻ nhánh', color: '#4FA043', height: 0.62 },
  { name: 'Trổ bông', color: '#A9B84A', height: 0.88 },
  { name: 'Chín', color: '#E3B93C', height: 0.95 },
];

export const MATERIALS = {
  wetSoil: '#6B4A33',
  drySoil: '#8C6A48',
  canalWater: '#6FB7B1',
  wood: '#9A6B3F',
  machine: '#C8553D',
  straw: '#E8CF86',
  ink: '#3B2F2A',
};

/** Keyframes over a 24h clock. Night wraps around midnight. */
const KEYS: [number, WorldColors][] = [
  [0, PALETTE.dem],
  [4.6, PALETTE.dem],
  [6.4, PALETTE.sang],
  [8.2, PALETTE.sang],
  [11, PALETTE.trua],
  [14.5, PALETTE.trua],
  [17.2, PALETTE.chieu],
  [18.4, PALETTE.chieu],
  [20.2, PALETTE.dem],
  [24, PALETTE.dem],
];

const smooth = (t: number) => t * t * (3 - 2 * t);

export function colorsAt(hour: number, out: WorldColors): WorldColors {
  const h = ((hour % 24) + 24) % 24;
  for (let i = 0; i < KEYS.length - 1; i++) {
    const [h0, c0] = KEYS[i];
    const [h1, c1] = KEYS[i + 1];
    if (h >= h0 && h <= h1) {
      const t = smooth((h - h0) / (h1 - h0 || 1));
      (Object.keys(out) as (keyof WorldColors)[]).forEach((k) => out[k].copy(c0[k]).lerp(c1[k], t));
      return out;
    }
  }
  return out;
}

export function newWorldColors(): WorldColors {
  return make('#000', '#000', '#000', '#000', '#000');
}

/** 0 at full night, 1 in full day, smooth through dawn and dusk. */
export function daylight(hour: number): number {
  const h = ((hour % 24) + 24) % 24;
  const up = Math.min(Math.max((h - 5) / 2, 0), 1);
  const down = Math.min(Math.max((20 - h) / 2, 0), 1);
  return smooth(Math.min(up, down));
}

export function phaseName(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  if (h >= 5 && h < 9) return 'Sáng sớm';
  if (h >= 9 && h < 15) return 'Trưa';
  if (h >= 15 && h < 19) return 'Chiều';
  return 'Đêm';
}
