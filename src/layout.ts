/**
 * Field layout in metres. The camera looks toward -z along a dirt path at x = 0,
 * with the main canal (kênh lớn) running beside it, like the HUD mockup.
 */
export const PATH = { x0: -1.6, x1: 1.6 };
export const CANAL = { x0: 2.6, x1: 6.6 };
export const FIELD = { x0: -125, x1: 125, z0: -206, z1: 32 };
export const DIKE_H = 0.18;
export const BRIDGES_Z = [14, -73, -161];
export const BRIDGE_HALF = 1.3;

export interface Plot {
  id: number;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  stage: number;
  flooded: boolean;
}

const PLOT_W = 22;
const PLOT_L = 28;
const GAP = 1.4;
const COLS = 5;
const ROWS = 8;

function hash(n: number) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export function buildPlots(): Plot[] {
  const plots: Plot[] = [];
  let id = 1;
  for (let r = 0; r < ROWS; r++) {
    const z1 = FIELD.z1 - 2 - r * (PLOT_L + GAP);
    const z0 = z1 - PLOT_L;
    for (const side of [-1, 1]) {
      for (let c = 0; c < COLS; c++) {
        const start = side > 0 ? CANAL.x1 + GAP : PATH.x0 - GAP;
        const a = start + side * c * (PLOT_W + GAP);
        const b = a + side * PLOT_W;
        // Mostly ripe plots near the path (golden field), greener ones further out.
        const h = hash(id * 3.1);
        let stage = 4;
        if (h < 0.12) stage = 0;
        else if (h < 0.24) stage = 1;
        else if (h < 0.4) stage = 2;
        else if (h < 0.58) stage = 3;
        // Ripe rice stands in a drained plot (máy gặt needs dry soil).
        plots.push({ id: id++, x0: Math.min(a, b), x1: Math.max(a, b), z0, z1, stage, flooded: stage < 4 });
      }
    }
  }
  return plots;
}

export function plotAt(plots: Plot[], x: number, z: number): Plot | undefined {
  return plots.find((p) => x > p.x0 && x < p.x1 && z > p.z0 && z < p.z1);
}

export function onBridge(z: number) {
  return BRIDGES_Z.some((b) => Math.abs(z - b) < BRIDGE_HALF);
}
