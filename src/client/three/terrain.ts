// Terrain shape and the rival's sites. Pure math (no DOM), shared by the scene and the camera fit.

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Where the rival's trebuchet and fortress stand (x, z). Both sit right of the wall's axis so the
 * 3/4 landscape view sees them beside your wall, and the raised portrait view sees them over it.
 */
export const TREB_SITE = { x: 9, z: -44 } as const;
export const FORT_SITE = { x: 15, z: -85 } as const;

/** Terrain height: courtyard plateau, a valley, the rival's hill and far ridges. */
export const terrainHeight = (x: number, z: number): number => {
  const n = Math.sin(x * 0.21 + z * 0.13) * 0.6 + Math.sin(x * 0.07 - z * 0.11) * 1.2 + Math.sin(x * 0.5 + z * 0.37) * 0.18;
  if (z > -2.5 && Math.abs(x) < 14) return 0;
  const edge = smooth(-2.5, -9, z);
  const valley = -6.5 * edge * (1 - smooth(-40, -56, z));
  // The rival's crag (flat top for the fortress) and a knoll for the trebuchet, high enough that
  // the engine stands clear of the valley floor.
  const crag = 7.5 * smooth(0, 1, 1.9 - Math.hypot((x - FORT_SITE.x) / 1.3, z - FORT_SITE.z) / 19);
  const spur = 8 * smooth(0, 1, 1.35 - Math.hypot((x - TREB_SITE.x) / 1.2, z - TREB_SITE.z) / 11);
  const rivalHill = Math.max(crag, spur);
  const rise = smooth(-44, -62, z) * 2;
  const ridges = smooth(-85, -150, z) * (22 + 10 * Math.sin(x * 0.045 + 1.3) + 6 * Math.sin(x * 0.11));
  const sides = smooth(16, 40, Math.abs(x)) * 6 * (1 - smooth(-60, -90, z));
  const near = Math.abs(x) >= 14 && z > -2.5 ? smooth(14, 22, Math.abs(x)) * 2.5 : 0;
  return valley + rivalHill + rise + ridges + sides + near + n * (0.3 + edge * 0.7);
};
