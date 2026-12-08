// The meadow's shape and where the fox and his picnic sit. Pure math (no DOM).

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The fox's seesaw knoll and his picnic, right of the garden's axis like a view across a meadow. */
// Same spots as Classic's trebuchet and fortress, so the shared camera rig frames them the same.
export const FOX_SITE = { x: 9, z: -44 } as const;
export const PICNIC_SITE = { x: 15, z: -85 } as const;
export const MILL_SITE = { x: 19, z: -62 } as const;

/** Gentle meadow: flat garden plot, a shallow dip, the fox's knoll, rolling hills behind. */
const rawHeight = (x: number, z: number): number => {
  if (z > -2.5 && Math.abs(x) < 16) return 0;
  const n = Math.sin(x * 0.12 + z * 0.09) * 0.5 + Math.sin(x * 0.05 - z * 0.07) * 0.8;
  const edge = smooth(-2.5, -10, z);
  const dip = -1.2 * edge * (1 - smooth(-20, -30, z));
  const knoll = 5 * smooth(0, 1, 1.35 - Math.hypot((x - FOX_SITE.x) / 1.2, z - FOX_SITE.z) / 11);
  const picnic = 2.5 * smooth(0, 1, 1.9 - Math.hypot((x - PICNIC_SITE.x) / 1.3, z - PICNIC_SITE.z) / 19);
  const mill = 9 * smooth(0, 1, 1.3 - Math.hypot((x - MILL_SITE.x) / 1.6, z - MILL_SITE.z) / 26);
  const hills = smooth(-55, -120, z) * (10 + 6 * Math.sin(x * 0.04 + 0.5) + 3 * Math.sin(x * 0.11));
  return dip + Math.max(knoll, picnic) + mill + hills + n * edge;
};

/** Bramble's picnic blanket on the lawn (fox.ts FORT_POS) lies on a level pad, so no prop sinks into the slope. */
const PAD = { x: 8.4, z: -6.5, r: 4.4 } as const;
const PAD_Y = rawHeight(PAD.x, PAD.z);

export const meadowHeight = (x: number, z: number): number => {
  const h = rawHeight(x, z);
  const k = smooth(0, 1, (PAD.r + 1.6 - Math.hypot(x - PAD.x, z - PAD.z)) / 1.6);
  return k > 0 ? h + (PAD_Y - h) * k : h;
};
